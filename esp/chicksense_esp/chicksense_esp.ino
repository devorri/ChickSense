/*
 * ChickSense - ESP32 / ESP8266 Environmental Monitor
 * Hardware:
 *   - DHT11 Temperature & Humidity Sensor
 *   - 16x2 I2C LCD Display (PCF8574 backpack, default address 0x27)
 * Features:
 *   - WiFiManager captive portal ("ChickSense-Setup") for easy Wi-Fi config
 *   - Auto-reconnect if Wi-Fi drops + hold BOOT/FLASH (GPIO 0) 3s to reset Wi-Fi
 *   - Live 16x2 LCD display (Temp, Humidity, NTP Date/Time, Wi-Fi & DB status)
 *   - Automatic HTTP POST to Supabase REST API (`sensor_readings` table)
 *
 * Required Arduino Libraries (install via Arduino IDE Library Manager):
 *   1. WiFiManager           (by tzapu)
 *   2. DHT sensor library    (by Adafruit) + Adafruit Unified Sensor
 *   3. LiquidCrystal I2C     (by Frank de Brabander)
 *
 * Default Wiring:
 *   [ESP32]
 *     DHT11 DATA  -> GPIO 4   (VCC -> 3.3V, GND -> GND)
 *     LCD I2C SDA -> GPIO 21  (VCC -> 5V/VIN, GND -> GND)
 *     LCD I2C SCL -> GPIO 22
 *     WiFi Reset  -> GPIO 0   (onboard BOOT button)
 *
 *   [ESP8266 (NodeMCU / Wemos D1 Mini)]
 *     DHT11 DATA  -> D4 / GPIO 2 (VCC -> 3.3V, GND -> GND)
 *     LCD I2C SDA -> D2 / GPIO 4 (VCC -> 5V/VIN, GND -> GND)
 *     LCD I2C SCL -> D1 / GPIO 5
 *     WiFi Reset  -> D3 / GPIO 0 (onboard FLASH button)
 */

#if defined(ESP32)
  #include <WiFi.h>
  #include <HTTPClient.h>
  #include <WiFiClientSecure.h>
  #define DHT_PIN        4
  #define RESET_BTN_PIN  0
#elif defined(ESP8266)
  #include <ESP8266WiFi.h>
  #include <ESP8266HTTPClient.h>
  #include <WiFiClientSecure.h>
  #define DHT_PIN        2   // D4 on NodeMCU / Wemos D1 Mini
  #define RESET_BTN_PIN  0   // D3 (FLASH button)
#else
  #error "This sketch supports ESP32 and ESP8266 boards only."
#endif

#include <Wire.h>
#include <time.h>
#include <LiquidCrystal_I2C.h>
#include <DHT.h>
#include <WiFiManager.h>

// ============================================================================
// USER CONFIGURATION
// ============================================================================
const char* DEVICE_ID         = "chicksense-01";
const char* SUPABASE_URL      = "https://aukstnweipxoqwjkqpwa.supabase.co";
const char* SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF1a3N0bndlaXB4b3F3amtxcHdhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxOTgxMDUsImV4cCI6MjExMTc3NDEwNX0.cCzpepG1ScNdKz3Yk4jT7xJPB6FoJx7Igk7JNwZwWfo";

const char* AP_NAME          = "ChickSense-Setup";
const char* AP_PASSWORD      = "chicksense123"; // min 8 chars, or "" for open AP

#define DHT_TYPE             DHT11
#define LCD_I2C_ADDR         0x27  // Try 0x3F if your LCD stays blank
#define LCD_COLS             16
#define LCD_ROWS             2

const unsigned long SENSOR_READ_INTERVAL_MS   = 2000;   // Read DHT11 every 2s
const unsigned long SUPABASE_SEND_INTERVAL_MS = 10000;  // Upload every 10s
const unsigned long WIFI_RESET_HOLD_MS        = 3000;   // Hold button 3s to reset Wi-Fi
const long          GMT_OFFSET_SEC            = 8 * 3600; // UTC+8 (change for your timezone)
const int           DAYLIGHT_OFFSET_SEC       = 0;

// ============================================================================
// OBJECTS & STATE
// ============================================================================
DHT dht(DHT_PIN, DHT_TYPE);
LiquidCrystal_I2C lcd(LCD_I2C_ADDR, LCD_COLS, LCD_ROWS);
WiFiManager wm;

// Custom degree (°) character for HD44780 LCDs
byte degreeChar[8] = {
  0b00110,
  0b01001,
  0b01001,
  0b00110,
  0b00000,
  0b00000,
  0b00000,
  0b00000
};

float lastTemp = NAN;
float lastHum  = NAN;
float lastHeatIndex = NAN;

unsigned long lastSensorReadMs = 0;
unsigned long lastSupabaseSendMs = 0;
unsigned long resetBtnPressStart = 0;
bool firstUploadDone = false;

String dbStatus = "WAIT";

// ============================================================================
// LCD & TIME HELPERS
// ============================================================================
void lcdPrintRow(uint8_t row, const char* text) {
  char buf[LCD_COLS + 1];
  snprintf(buf, sizeof(buf), "%-16.16s", text);
  lcd.setCursor(0, row);
  lcd.print(buf);
}

bool getFormattedDateTime(char* outBuf, size_t len) {
  time_t nowSec = time(nullptr);
  if (nowSec < 100000) return false; // NTP not synced yet
  struct tm timeInfo;
  localtime_r(&nowSec, &timeInfo);
  snprintf(
    outBuf,
    len,
    "%02d/%02d %02d:%02d",
    timeInfo.tm_mon + 1,
    timeInfo.tm_mday,
    timeInfo.tm_hour,
    timeInfo.tm_min
  );
  return true;
}

void showReadingsOnLCD(float temp, float hum, const String& statusText) {
  // Row 0: "T:32.5°C H:60%  " (clamped to 16 chars; custom degree char is slot 1)
  if (isnan(temp) || isnan(hum)) {
    lcdPrintRow(0, "DHT11 Read Error");
  } else {
    char tBuf[8];
    char hBuf[8];
    char row0[24];
    dtostrf(temp, 4, 1, tBuf);
    dtostrf(hum, 2, 0, hBuf);
    snprintf(row0, sizeof(row0), "T:%s%cC H:%s%%", tBuf, (char)1, hBuf);
    lcdPrintRow(0, row0);
  }

  // Row 1: Date & Time + DB sync status (falls back to WiFi/DB status until NTP syncs)
  char row1[24];
  char dtBuf[16];
  if (WiFi.status() == WL_CONNECTED && getFormattedDateTime(dtBuf, sizeof(dtBuf))) {
    snprintf(row1, sizeof(row1), "%s %s", dtBuf, statusText.c_str());
  } else {
    const char* wifiState = (WiFi.status() == WL_CONNECTED) ? "OK" : "NO";
    snprintf(row1, sizeof(row1), "WiFi:%s DB:%s", wifiState, statusText.c_str());
  }
  lcdPrintRow(1, row1);
}

// Called when WiFiManager enters Access Point config mode
void configModeCallback(WiFiManager* myWiFiManager) {
  Serial.println("[WiFiManager] Entered config portal mode");
  Serial.print("[WiFiManager] AP: ");
  Serial.println(myWiFiManager->getConfigPortalSSID());
  Serial.print("[WiFiManager] IP: ");
  Serial.println(WiFi.softAPIP());

  lcdPrintRow(0, "WiFi Setup Mode");
  lcdPrintRow(1, AP_NAME);
}

// ============================================================================
// SUPABASE UPLOAD
// ============================================================================
bool sendReadingToSupabase(float temp, float hum, float heatIndex) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("[Supabase] Skipped: Wi-Fi disconnected");
    dbStatus = "NOWIFI";
    return false;
  }

  String endpoint = String(SUPABASE_URL) + "/rest/v1/sensor_readings";

  char payload[160];
  snprintf(
    payload,
    sizeof(payload),
    "{\"device_id\":\"%s\",\"temperature\":%.1f,\"humidity\":%.1f,\"heat_index\":%.1f}",
    DEVICE_ID,
    temp,
    hum,
    heatIndex
  );

  HTTPClient http;
  WiFiClientSecure client;
  // NOTE: setInsecure() skips TLS certificate verification for easy setup.
  // For production hardening, replace with client.setCACert(SUPABASE_ROOT_CA).
  client.setInsecure();

  if (!http.begin(client, endpoint)) {
    Serial.println("[Supabase] Failed to initialize HTTP client");
    dbStatus = "ERR";
    return false;
  }

  http.setTimeout(8000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("apikey", SUPABASE_ANON_KEY);
  http.addHeader("Authorization", String("Bearer ") + SUPABASE_ANON_KEY);
  http.addHeader("Prefer", "return=minimal");

  int httpCode = http.POST(String(payload));
  bool success = (httpCode == HTTP_CODE_CREATED || httpCode == HTTP_CODE_OK || httpCode == 204);

  if (success) {
    Serial.printf("[Supabase] Sent OK (%d): %s\n", httpCode, payload);
    dbStatus = "OK";
  } else {
    Serial.printf("[Supabase] Failed (%d): %s\n", httpCode, http.errorToString(httpCode).c_str());
    String response = http.getString();
    if (response.length() > 0) {
      Serial.println("[Supabase] Response: " + response);
    }
    dbStatus = "ERR";
  }

  http.end();
  return success;
}

// ============================================================================
// WIFI RESET BUTTON HANDLER
// ============================================================================
void checkWiFiResetButton() {
  if (digitalRead(RESET_BTN_PIN) == LOW) {
    if (resetBtnPressStart == 0) {
      resetBtnPressStart = millis();
    } else if (millis() - resetBtnPressStart >= WIFI_RESET_HOLD_MS) {
      Serial.println("[WiFiManager] Reset button held -> clearing Wi-Fi settings");
      lcdPrintRow(0, "Resetting WiFi..");
      lcdPrintRow(1, "Please wait");
      wm.resetSettings();
      delay(1000);
      ESP.restart();
    }
  } else {
    resetBtnPressStart = 0;
  }
}

// ============================================================================
// SETUP & LOOP
// ============================================================================
void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n=== ChickSense Booting ===");

  pinMode(RESET_BTN_PIN, INPUT_PULLUP);

  // Initialize I2C & LCD
  Wire.begin();
  lcd.init();
  lcd.backlight();
  lcd.createChar(1, degreeChar);
  lcdPrintRow(0, "ChickSense v1.0");
  lcdPrintRow(1, "Connecting WiFi");

  // Initialize DHT11
  dht.begin();

  // Configure WiFiManager
  wm.setAPCallback(configModeCallback);
  wm.setConfigPortalTimeout(180); // Restart & retry if portal idle for 3 mins
  wm.setConnectTimeout(20);

  bool connected;
  if (strlen(AP_PASSWORD) >= 8) {
    connected = wm.autoConnect(AP_NAME, AP_PASSWORD);
  } else {
    connected = wm.autoConnect(AP_NAME);
  }

  if (!connected) {
    Serial.println("[WiFiManager] Failed to connect or timed out. Rebooting...");
    lcdPrintRow(0, "WiFi Timeout");
    lcdPrintRow(1, "Rebooting...");
    delay(2000);
    ESP.restart();
  }

  Serial.print("[WiFi] Connected! IP: ");
  Serial.println(WiFi.localIP());

  WiFi.setAutoReconnect(true);
  WiFi.persistent(true);

  // Sync clock via NTP so LCD displays live Date & Time (UTC+8)
  configTime(GMT_OFFSET_SEC, DAYLIGHT_OFFSET_SEC, "pool.ntp.org", "time.nist.gov");

  lcdPrintRow(0, "WiFi Connected!");
  lcdPrintRow(1, WiFi.localIP().toString().c_str());
  delay(1500);
}

void loop() {
  checkWiFiResetButton();

  unsigned long now = millis();

  // 1. Read DHT11 sensor periodically and update LCD
  if (lastSensorReadMs == 0 || now - lastSensorReadMs >= SENSOR_READ_INTERVAL_MS) {
    lastSensorReadMs = now;

    float h = dht.readHumidity();
    float t = dht.readTemperature(); // Celsius

    if (isnan(h) || isnan(t)) {
      Serial.println("[DHT11] Failed to read from sensor!");
    } else {
      lastHum = h;
      lastTemp = t;
      lastHeatIndex = dht.computeHeatIndex(t, h, false);
      Serial.printf("[DHT11] Temp: %.1f C | Hum: %.1f%% | HI: %.1f C\n",
                    lastTemp, lastHum, lastHeatIndex);
    }

    showReadingsOnLCD(lastTemp, lastHum, dbStatus);
  }

  // 2. Upload latest valid reading to Supabase (immediately on first valid read, then every 10s)
  if (!isnan(lastTemp) && !isnan(lastHum) &&
      (!firstUploadDone || now - lastSupabaseSendMs >= SUPABASE_SEND_INTERVAL_MS)) {
    lastSupabaseSendMs = now;
    firstUploadDone = true;

    lcdPrintRow(1, "Syncing DB...   ");
    sendReadingToSupabase(lastTemp, lastHum, lastHeatIndex);
    showReadingsOnLCD(lastTemp, lastHum, dbStatus);
  }
}
