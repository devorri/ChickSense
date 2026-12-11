-- ============================================================================
-- ChickSense - Supabase Database Schema (Idempotent & Login-Ready)
-- Run this script in your Supabase Dashboard -> SQL Editor -> New Query
-- Safe to re-run on an existing ChickSense database.
-- ============================================================================

-- 1. DEVICES TABLE
-- Stores registered ESP32/ESP8266 nodes and their safe brooder thresholds.
CREATE TABLE IF NOT EXISTS public.devices (
  device_id      TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  location       TEXT DEFAULT 'Brooder 1',
  temp_min       REAL NOT NULL DEFAULT 30.0,   -- °C (adjust per chick age/week)
  temp_max       REAL NOT NULL DEFAULT 35.0,   -- °C
  humidity_min   REAL NOT NULL DEFAULT 50.0,   -- %
  humidity_max   REAL NOT NULL DEFAULT 70.0,   -- %
  status         TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('online', 'offline')),
  last_seen_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT devices_temp_range_chk CHECK (temp_min < temp_max),
  CONSTRAINT devices_humidity_range_chk CHECK (humidity_min >= 0 AND humidity_max <= 100 AND humidity_min < humidity_max)
);

-- Ensure threshold check constraints exist when upgrading an existing table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'devices_temp_range_chk'
  ) THEN
    ALTER TABLE public.devices
      ADD CONSTRAINT devices_temp_range_chk CHECK (temp_min < temp_max);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'devices_humidity_range_chk'
  ) THEN
    ALTER TABLE public.devices
      ADD CONSTRAINT devices_humidity_range_chk
      CHECK (humidity_min >= 0 AND humidity_max <= 100 AND humidity_min < humidity_max);
  END IF;
END $$;

-- 2. SENSOR READINGS TABLE
-- Stores time-series temperature & humidity readings sent by the ESP.
CREATE TABLE IF NOT EXISTS public.sensor_readings (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  device_id      TEXT NOT NULL REFERENCES public.devices(device_id) ON DELETE CASCADE,
  temperature    REAL NOT NULL,
  humidity       REAL NOT NULL,
  heat_index     REAL,
  recorded_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sensor_readings_device_time
  ON public.sensor_readings (device_id, recorded_at DESC);

-- 3. ALERTS TABLE
-- Automatically logs out-of-range temperature or humidity events.
CREATE TABLE IF NOT EXISTS public.alerts (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  device_id      TEXT NOT NULL REFERENCES public.devices(device_id) ON DELETE CASCADE,
  reading_id     BIGINT REFERENCES public.sensor_readings(id) ON DELETE SET NULL,
  alert_type     TEXT NOT NULL CHECK (alert_type IN ('temp_high', 'temp_low', 'humidity_high', 'humidity_low')),
  message        TEXT NOT NULL,
  severity       TEXT NOT NULL DEFAULT 'warning' CHECK (severity IN ('warning', 'critical')),
  acknowledged   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_alerts_device_unack
  ON public.alerts (device_id, acknowledged, created_at DESC);

-- 4. ADMINS TABLE
-- Stores farm admin accounts for dashboard login.
-- Protected by RLS: anonymous clients CANNOT read/write this table directly;
-- login is verified server-side via public.verify_admin_login().
CREATE TABLE IF NOT EXISTS public.admins (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username       TEXT NOT NULL UNIQUE,
  email          TEXT NOT NULL UNIQUE,
  password       TEXT NOT NULL,
  full_name      TEXT NOT NULL DEFAULT 'Farm Admin',
  role           TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'operator')),
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at  TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Upgrade columns safely if public.admins was already created earlier
ALTER TABLE public.admins ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.admins ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_admins_username_lower ON public.admins (lower(username));
CREATE INDEX IF NOT EXISTS idx_admins_email_lower ON public.admins (lower(email));

-- ============================================================================
-- AUTHENTICATION RPC: Server-side admin login (does not expose password column)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.verify_admin_login(
  p_identifier TEXT,
  p_password   TEXT
)
RETURNS TABLE (
  id             BIGINT,
  username       TEXT,
  email          TEXT,
  full_name      TEXT,
  role           TEXT,
  last_login_at  TIMESTAMPTZ,
  created_at     TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin public.admins%ROWTYPE;
BEGIN
  SELECT *
  INTO v_admin
  FROM public.admins a
  WHERE (lower(a.username) = lower(trim(p_identifier))
         OR lower(a.email) = lower(trim(p_identifier)))
    AND a.is_active = TRUE
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_admin.password IS DISTINCT FROM p_password THEN
    RETURN;
  END IF;

  UPDATE public.admins
  SET last_login_at = now()
  WHERE public.admins.id = v_admin.id
  RETURNING public.admins.last_login_at INTO v_admin.last_login_at;

  RETURN QUERY
  SELECT
    v_admin.id,
    v_admin.username,
    v_admin.email,
    v_admin.full_name,
    v_admin.role,
    v_admin.last_login_at,
    v_admin.created_at;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_admin_login(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_admin_login(TEXT, TEXT) TO anon, authenticated;

-- ============================================================================
-- TRIGGERS: Auto-register/update device heartbeat & evaluate alerts on insert
-- ============================================================================

-- Before inserting a reading, ensure the device exists and mark it online.
CREATE OR REPLACE FUNCTION public.handle_device_heartbeat()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.devices (device_id, name, status, last_seen_at)
  VALUES (NEW.device_id, NEW.device_id, 'online', NEW.recorded_at)
  ON CONFLICT (device_id)
  DO UPDATE SET
    status = 'online',
    last_seen_at = EXCLUDED.last_seen_at;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_device_heartbeat ON public.sensor_readings;
CREATE TRIGGER trg_device_heartbeat
  BEFORE INSERT ON public.sensor_readings
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_device_heartbeat();

-- After inserting a reading, check thresholds and generate alerts with a 5-min
-- deduplication cooldown so 10-second ESP uploads don't flood the alerts table.
CREATE OR REPLACE FUNCTION public.evaluate_sensor_alerts()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  dev public.devices%ROWTYPE;
  v_severity TEXT;
BEGIN
  SELECT * INTO dev FROM public.devices WHERE device_id = NEW.device_id;

  IF NEW.temperature > dev.temp_max THEN
    v_severity := CASE WHEN NEW.temperature >= dev.temp_max + 2.0 THEN 'critical' ELSE 'warning' END;
    IF NOT EXISTS (
      SELECT 1 FROM public.alerts
      WHERE device_id = NEW.device_id
        AND alert_type = 'temp_high'
        AND acknowledged = FALSE
        AND created_at > now() - interval '5 minutes'
        AND (severity = 'critical' OR v_severity = 'warning')
    ) THEN
      INSERT INTO public.alerts (device_id, reading_id, alert_type, message, severity)
      VALUES (
        NEW.device_id,
        NEW.id,
        'temp_high',
        format('High temperature: %s°C (max %s°C)', round(NEW.temperature::numeric, 1), round(dev.temp_max::numeric, 1)),
        v_severity
      );
    END IF;
  ELSIF NEW.temperature < dev.temp_min THEN
    v_severity := CASE WHEN NEW.temperature <= dev.temp_min - 2.0 THEN 'critical' ELSE 'warning' END;
    IF NOT EXISTS (
      SELECT 1 FROM public.alerts
      WHERE device_id = NEW.device_id
        AND alert_type = 'temp_low'
        AND acknowledged = FALSE
        AND created_at > now() - interval '5 minutes'
        AND (severity = 'critical' OR v_severity = 'warning')
    ) THEN
      INSERT INTO public.alerts (device_id, reading_id, alert_type, message, severity)
      VALUES (
        NEW.device_id,
        NEW.id,
        'temp_low',
        format('Low temperature: %s°C (min %s°C)', round(NEW.temperature::numeric, 1), round(dev.temp_min::numeric, 1)),
        v_severity
      );
    END IF;
  END IF;

  IF NEW.humidity > dev.humidity_max THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.alerts
      WHERE device_id = NEW.device_id
        AND alert_type = 'humidity_high'
        AND acknowledged = FALSE
        AND created_at > now() - interval '5 minutes'
    ) THEN
      INSERT INTO public.alerts (device_id, reading_id, alert_type, message, severity)
      VALUES (
        NEW.device_id,
        NEW.id,
        'humidity_high',
        format('High humidity: %s%% (max %s%%)', round(NEW.humidity::numeric, 1), round(dev.humidity_max::numeric, 1)),
        'warning'
      );
    END IF;
  ELSIF NEW.humidity < dev.humidity_min THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.alerts
      WHERE device_id = NEW.device_id
        AND alert_type = 'humidity_low'
        AND acknowledged = FALSE
        AND created_at > now() - interval '5 minutes'
    ) THEN
      INSERT INTO public.alerts (device_id, reading_id, alert_type, message, severity)
      VALUES (
        NEW.device_id,
        NEW.id,
        'humidity_low',
        format('Low humidity: %s%% (min %s%%)', round(NEW.humidity::numeric, 1), round(dev.humidity_min::numeric, 1)),
        'warning'
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_evaluate_sensor_alerts ON public.sensor_readings;
CREATE TRIGGER trg_evaluate_sensor_alerts
  AFTER INSERT ON public.sensor_readings
  FOR EACH ROW
  EXECUTE FUNCTION public.evaluate_sensor_alerts();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sensor_readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;

-- Devices policies
DROP POLICY IF EXISTS "Allow read devices" ON public.devices;
CREATE POLICY "Allow read devices"
  ON public.devices FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Allow update devices" ON public.devices;
CREATE POLICY "Allow update devices"
  ON public.devices FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Sensor readings policies (ESP32/ESP8266 inserts using anon key)
DROP POLICY IF EXISTS "Allow read sensor readings" ON public.sensor_readings;
CREATE POLICY "Allow read sensor readings"
  ON public.sensor_readings FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Allow insert sensor readings" ON public.sensor_readings;
CREATE POLICY "Allow insert sensor readings"
  ON public.sensor_readings FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

-- Alerts policies
DROP POLICY IF EXISTS "Allow read alerts" ON public.alerts;
CREATE POLICY "Allow read alerts"
  ON public.alerts FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Allow acknowledge alerts" ON public.alerts;
CREATE POLICY "Allow acknowledge alerts"
  ON public.alerts FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Admins policies: LOCK DOWN direct client access!
-- Clients must authenticate via public.verify_admin_login() RPC instead.
DROP POLICY IF EXISTS "Allow read admins" ON public.admins;
DROP POLICY IF EXISTS "Allow manage admins" ON public.admins;

-- ============================================================================
-- REALTIME SUBSCRIPTIONS (for live dashboard updates)
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'sensor_readings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.sensor_readings;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'devices'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.devices;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'alerts'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.alerts;
  END IF;
END $$;

-- ============================================================================
-- SEED DEFAULT DEVICE & ADMIN
-- ============================================================================
INSERT INTO public.devices (device_id, name, location, temp_min, temp_max, humidity_min, humidity_max)
VALUES ('chicksense-01', 'ChickSense Brooder 1', 'Coop A', 30.0, 35.0, 50.0, 70.0)
ON CONFLICT (device_id) DO NOTHING;

INSERT INTO public.admins (username, email, password, full_name, role)
VALUES ('admin', 'admin@chicksense.farm', 'admin123', 'Farm Administrator', 'admin')
ON CONFLICT DO NOTHING;
