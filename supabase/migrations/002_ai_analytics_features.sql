-- KYSA Migration 002: AI Prescription Translator, Medicine Finder, Expiry Loss & Stockout Frequency Analytics
-- Strict store_id isolation with Supabase Row Level Security (RLS)

-- 1. Prescription Scans
CREATE TABLE IF NOT EXISTS prescription_scans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  image_path TEXT NOT NULL DEFAULT '',
  extracted_text TEXT NOT NULL DEFAULT '',
  ocr_engine TEXT NOT NULL DEFAULT 'tesseract',
  processing_status TEXT NOT NULL DEFAULT 'processed' CHECK (processing_status IN ('pending', 'processed', 'unclear', 'failed')),
  retention_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Prescription Extractions
CREATE TABLE IF NOT EXISTS prescription_extractions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  prescription_scan_id UUID NOT NULL REFERENCES prescription_scans(id) ON DELETE CASCADE,
  medicine_name TEXT NOT NULL DEFAULT '',
  composition TEXT NOT NULL DEFAULT '',
  strength TEXT NOT NULL DEFAULT '',
  dosage_instructions TEXT NOT NULL DEFAULT '',
  frequency TEXT NOT NULL DEFAULT '',
  duration TEXT NOT NULL DEFAULT '',
  quantity TEXT NOT NULL DEFAULT '',
  other_instructions TEXT NOT NULL DEFAULT '',
  simple_explanation TEXT NOT NULL DEFAULT '',
  uncertain_words JSONB NOT NULL DEFAULT '[]'::jsonb,
  warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
  confidence_score NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (confidence_score >= 0 AND confidence_score <= 100),
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'edited', 'confirmed', 'doctor_clarification_needed')),
  verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Medicine Scans (Camera-Based Composition Matching)
CREATE TABLE IF NOT EXISTS medicine_scans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  scanned_by UUID REFERENCES users(id) ON DELETE SET NULL,
  image_path TEXT NOT NULL DEFAULT '',
  extracted_text TEXT NOT NULL DEFAULT '',
  extracted_name TEXT NOT NULL DEFAULT '',
  extracted_composition TEXT NOT NULL DEFAULT '',
  extracted_strength TEXT NOT NULL DEFAULT '',
  extracted_dosage_form TEXT NOT NULL DEFAULT '',
  extracted_manufacturer TEXT NOT NULL DEFAULT '',
  release_type TEXT NOT NULL DEFAULT '',
  processing_status TEXT NOT NULL DEFAULT 'processed' CHECK (processing_status IN ('pending', 'processed', 'insufficient_info', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Medicine Scan Matches
CREATE TABLE IF NOT EXISTS medicine_scan_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  medicine_scan_id UUID NOT NULL REFERENCES medicine_scans(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
  match_score NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (match_score >= 0 AND match_score <= 100),
  match_status TEXT NOT NULL DEFAULT 'possible_match' CHECK (match_status IN ('strong_match', 'possible_match', 'insufficient_info', 'no_match')),
  match_reason TEXT NOT NULL DEFAULT '',
  mismatch_details TEXT NOT NULL DEFAULT '',
  pharmacist_verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (pharmacist_verification_status IN ('pending', 'verified', 'rejected')),
  verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Expiry Loss Records
CREATE TABLE IF NOT EXISTS expiry_loss_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES medicine_batches(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
  quantity_written_off INTEGER NOT NULL CHECK (quantity_written_off > 0),
  inventory_cost NUMERIC(12,2) NOT NULL CHECK (inventory_cost >= 0),
  actual_loss_amount NUMERIC(12,2) NOT NULL CHECK (actual_loss_amount >= 0),
  recovery_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (recovery_amount >= 0),
  recovery_status TEXT NOT NULL DEFAULT 'none' CHECK (recovery_status IN ('none', 'pending_credit', 'recovered')),
  write_off_date DATE NOT NULL DEFAULT CURRENT_DATE,
  reason TEXT NOT NULL DEFAULT 'Expired stock write-off',
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Stockout Incidents (State-transition tracking)
CREATE TABLE IF NOT EXISTS stockout_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
  batch_or_inventory_reference TEXT NOT NULL DEFAULT '',
  stockout_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  restocked_at TIMESTAMPTZ,
  incident_status TEXT NOT NULL DEFAULT 'active' CHECK (incident_status IN ('active', 'resolved')),
  duration_hours NUMERIC(10,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_rx_scans_store ON prescription_scans(store_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rx_ext_scan ON prescription_extractions(prescription_scan_id);
CREATE INDEX IF NOT EXISTS idx_med_scans_store ON medicine_scans(store_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_med_matches_scan ON medicine_scan_matches(medicine_scan_id);
CREATE INDEX IF NOT EXISTS idx_expiry_loss_store_date ON expiry_loss_records(store_id, write_off_date DESC);
CREATE INDEX IF NOT EXISTS idx_stockout_store_med ON stockout_incidents(store_id, medicine_id, incident_status);

-- Row Level Security
ALTER TABLE prescription_scans ENABLE ROW LEVEL SECURITY;
ALTER TABLE prescription_extractions ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicine_scans ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicine_scan_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE expiry_loss_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE stockout_incidents ENABLE ROW LEVEL SECURITY;

CREATE POLICY store_isolation_rx_scans ON prescription_scans FOR ALL USING (store_id = current_user_store_id());
CREATE POLICY store_isolation_rx_extractions ON prescription_extractions FOR ALL USING (store_id = current_user_store_id());
CREATE POLICY store_isolation_med_scans ON medicine_scans FOR ALL USING (store_id = current_user_store_id());
CREATE POLICY store_isolation_med_matches ON medicine_scan_matches FOR ALL USING (store_id = current_user_store_id());
CREATE POLICY store_isolation_expiry_loss ON expiry_loss_records FOR ALL USING (store_id = current_user_store_id());
CREATE POLICY store_isolation_stockout ON stockout_incidents FOR ALL USING (store_id = current_user_store_id());
