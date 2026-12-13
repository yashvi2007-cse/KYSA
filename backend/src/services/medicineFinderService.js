import { v4 as uuidv4 } from 'uuid';
import { withTransaction } from '../db/localDb.js';
import { logAudit } from '../utils/audit.js';

const DOSAGE_FORMS = ['tablet', 'capsule', 'syrup', 'injection', 'ointment', 'gel', 'drops', 'suspension', 'powder'];
const RELEASE_TYPES = ['SR', 'ER', 'CR', 'XL', 'DR', 'MR', 'PR'];

export function extractPackagingAttributes(rawText = '') {
  const text = (rawText || '').trim();
  const lower = text.toLowerCase();

  // Extract strengths (e.g. 650mg, 500 mg, 40mg + 30mg)
  const strengthMatches = text.match(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)\b/gi) || [];
  const extractedStrength = [...new Set(strengthMatches.map((s) => s.replace(/\s+/g, '').toLowerCase()))].join(' + ');

  // Extract dosage form
  let extractedDosageForm = '';
  for (const form of DOSAGE_FORMS) {
    if (new RegExp(`\\b${form}s?\\b`, 'i').test(lower)) {
      extractedDosageForm = form.charAt(0).toUpperCase() + form.slice(1);
      break;
    }
  }

  // Extract release type
  let releaseType = '';
  for (const rt of RELEASE_TYPES) {
    if (new RegExp(`\\b${rt}\\b`, 'i').test(text)) {
      releaseType = rt;
      break;
    }
  }

  // Clean meaningful tokens for name / composition / manufacturer matching
  const stopWords = new Set(['ip', 'bp', 'usp', 'each', 'film', 'coated', 'contains', 'store', 'keep', 'reach', 'children', 'batch', 'mfg', 'exp', 'mrp', 'rs', 'incl', 'taxes', 'for', 'use', 'only', 'india', 'ltd', 'pvt']);
  const tokens = lower
    .replace(/[^a-z0-9\s+]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !stopWords.has(t));

  return {
    extractedText: text,
    extractedStrength,
    extractedDosageForm,
    releaseType,
    tokens: [...new Set(tokens)],
  };
}

export function scanAndMatchMedicine(db, {
  storeId,
  userId,
  imagePath = '',
  extractedText = '',
  manualOverrides = {},
}) {
  const attrs = extractPackagingAttributes(extractedText);
  const extractedName = (manualOverrides.name || '').trim();
  const extractedComposition = (manualOverrides.composition || '').trim();
  const extractedStrength = (manualOverrides.strength || attrs.extractedStrength || '').trim();
  const extractedForm = (manualOverrides.dosageForm || attrs.extractedDosageForm || '').trim();
  const releaseType = (manualOverrides.releaseType || attrs.releaseType || '').trim();
  const extractedMfg = (manualOverrides.manufacturer || '').trim();

  const searchTokens = [
    ...attrs.tokens,
    ...extractedName.toLowerCase().split(/\s+/),
    ...extractedComposition.toLowerCase().split(/\s+/),
  ].filter((t) => t.length >= 3);

  const hasEnoughInfo = searchTokens.length >= 1 || Boolean(extractedComposition) || Boolean(extractedName);
  const today = new Date().toISOString().slice(0, 10);

  // Query ONLY this store's authorised medicine catalogue
  const meds = db.prepare(`
    SELECT m.*,
      COALESCE(SUM(CASE WHEN b.expiry_date > ? AND b.is_active = 1 THEN b.available_quantity ELSE 0 END), 0) AS available_stock,
      MIN(CASE WHEN b.expiry_date > ? AND b.available_quantity > 0 AND b.is_active = 1 THEN b.expiry_date ELSE NULL END) AS nearest_expiry,
      COUNT(CASE WHEN b.expiry_date > ? AND b.available_quantity > 0 AND b.is_active = 1 THEN 1 ELSE NULL END) AS eligible_batches
    FROM medicines m
    LEFT JOIN medicine_batches b ON b.medicine_id = m.id AND b.store_id = m.store_id
    WHERE m.store_id = ? AND m.is_deleted = 0
    GROUP BY m.id
  `).all(today, today, today, storeId);

  const scored = meds.map((med) => {
    let score = 0;
    const reasons = [];
    const mismatches = [];

    const medNameLower = `${med.name} ${med.brand_name}`.toLowerCase();
    const medCompLower = `${med.generic_name} ${med.composition} ${med.salt_name}`.toLowerCase();
    const medFullLower = `${medNameLower} ${medCompLower} ${med.manufacturer}`.toLowerCase();

    // 1. Composition / Active ingredient match (up to 40 pts)
    const compTokens = medCompLower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((t) => t.length >= 4);
    const matchedComp = compTokens.filter((ct) => searchTokens.some((st) => st.includes(ct) || ct.includes(st)));
    if (matchedComp.length > 0) {
      const pts = Math.min(40, matchedComp.length * 20);
      score += pts;
      reasons.push(`Active ingredient match (${[...new Set(matchedComp)].join(', ')})`);
    } else if (extractedComposition) {
      mismatches.push(`Composition mismatch: scanned "${extractedComposition}" vs catalogue "${med.composition || med.generic_name}"`);
    }

    // 2. Partial or exact medicine/brand name match (up to 25 pts)
    const nameTokens = medNameLower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((t) => t.length >= 3);
    const matchedName = nameTokens.filter((nt) => searchTokens.some((st) => st === nt || (st.length >= 4 && nt.startsWith(st))));
    if (matchedName.length > 0) {
      score += Math.min(25, matchedName.length * 15);
      reasons.push(`Name/brand token match (${[...new Set(matchedName)].join(', ')})`);
    }

    // 3. Strength & concentration check (up to 20 pts or explicit mismatch penalty)
    const catStrengths = (medFullLower.match(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)\b/gi) || [])
      .map((s) => s.replace(/\s+/g, '').toLowerCase());
    if (extractedStrength && catStrengths.length > 0) {
      const scanStrengthList = extractedStrength.toLowerCase().split(/\s*\+\s*/);
      const strengthOverlap = scanStrengthList.some((ss) => catStrengths.includes(ss));
      if (strengthOverlap) {
        score += 20;
        reasons.push(`Strength verified (${extractedStrength})`);
      } else {
        score = Math.max(0, score - 25);
        mismatches.push(`Strength mismatch: scanned ${extractedStrength} vs catalogue ${catStrengths.join(' / ')}`);
      }
    } else if (!extractedStrength) {
      mismatches.push('Strength not visible in scan — manual check required');
    }

    // 4. Dosage form check (up to 10 pts)
    if (extractedForm) {
      if (med.category.toLowerCase().includes(extractedForm.toLowerCase()) || medNameLower.includes(extractedForm.toLowerCase())) {
        score += 10;
        reasons.push(`Dosage form matches (${extractedForm})`);
      } else {
        score = Math.max(0, score - 15);
        mismatches.push(`Dosage form mismatch: scanned ${extractedForm} vs catalogue ${med.category}`);
      }
    }

    // 5. Release characteristics check (SR / ER / CR / XL vs IR)
    const catRelease = RELEASE_TYPES.find((rt) => new RegExp(`\\b${rt}\\b`, 'i').test(`${med.name} ${med.composition}`));
    if (releaseType || catRelease) {
      if (releaseType && catRelease && releaseType.toUpperCase() === catRelease) {
        score += 5;
        reasons.push(`Release profile matches (${releaseType})`);
      } else if (releaseType !== (catRelease || '')) {
        score = Math.max(0, score - 20);
        mismatches.push(`Release characteristic mismatch: scanned "${releaseType || 'Immediate'}" vs catalogue "${catRelease || 'Immediate'}"`);
      }
    }

    // 6. Manufacturer check (up to 5 pts)
    if (extractedMfg && med.manufacturer.toLowerCase().includes(extractedMfg.toLowerCase())) {
      score += 5;
      reasons.push(`Manufacturer matches (${med.manufacturer})`);
    }

    const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
    const hasCoreMatch = matchedComp.length > 0 || matchedName.length > 0;
    let matchStatus = 'no_match';
    if (!hasEnoughInfo) matchStatus = 'insufficient_info';
    else if (clampedScore >= 70 && mismatches.length === 0) matchStatus = 'strong_match';
    else if (clampedScore >= 30 || hasCoreMatch) matchStatus = 'possible_match';

    return {
      med,
      matchScore: clampedScore,
      hasCoreMatch,
      matchStatus,
      matchReason: reasons.join('; ') || 'No direct attribute match',
      mismatchDetails: mismatches.join('; '),
    };
  })
    .filter((m) => m.matchScore >= 25 || m.hasCoreMatch)
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 8);

  const processingStatus = !hasEnoughInfo ? 'insufficient_info' : 'processed';
  const scanId = uuidv4();

  return withTransaction(db, () => {
    db.prepare(`
      INSERT INTO medicine_scans (
        id, store_id, scanned_by, image_path, extracted_text, extracted_name,
        extracted_composition, extracted_strength, extracted_dosage_form,
        extracted_manufacturer, release_type, processing_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      scanId, storeId, userId, imagePath, extractedText, extractedName,
      extractedComposition, extractedStrength, extractedForm,
      extractedMfg, releaseType, processingStatus
    );

    for (const m of scored) {
      db.prepare(`
        INSERT INTO medicine_scan_matches (
          id, store_id, medicine_scan_id, medicine_id, match_score,
          match_status, match_reason, mismatch_details, pharmacist_verification_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
      `).run(
        uuidv4(), storeId, scanId, m.med.id, m.matchScore,
        m.matchStatus, m.matchReason, m.mismatchDetails
      );
    }

    logAudit(db, {
      storeId,
      userId,
      action: 'MEDICINE_FINDER_SCAN',
      entityType: 'medicine_scan',
      entityId: scanId,
      details: { processingStatus, matchCount: scored.length },
    });

    return getMedicineScanById(db, storeId, scanId);
  });
}

export function getMedicineScanById(db, storeId, scanId) {
  const scan = db.prepare(`SELECT * FROM medicine_scans WHERE id = ? AND store_id = ?`).get(scanId, storeId);
  if (!scan) return null;
  const today = new Date().toISOString().slice(0, 10);

  const matches = db.prepare(`
    SELECT msm.*, m.name AS medicine_name, m.brand_name, m.generic_name, m.composition,
           m.category AS dosage_form, m.manufacturer, m.rack_location,
      COALESCE(SUM(CASE WHEN b.expiry_date > ? AND b.is_active = 1 THEN b.available_quantity ELSE 0 END), 0) AS available_stock,
      MIN(CASE WHEN b.expiry_date > ? AND b.available_quantity > 0 AND b.is_active = 1 THEN b.expiry_date ELSE NULL END) AS nearest_expiry,
      COUNT(CASE WHEN b.expiry_date > ? AND b.available_quantity > 0 AND b.is_active = 1 THEN 1 ELSE NULL END) AS active_batches
    FROM medicine_scan_matches msm
    JOIN medicines m ON m.id = msm.medicine_id
    LEFT JOIN medicine_batches b ON b.medicine_id = m.id AND b.store_id = m.store_id
    WHERE msm.medicine_scan_id = ? AND msm.store_id = ?
    GROUP BY msm.id
    ORDER BY msm.match_score DESC
  `).all(today, today, today, scanId, storeId);

  const overallStatus = scan.processing_status === 'insufficient_info'
    ? 'insufficient_info'
    : matches.length === 0
      ? 'no_match'
      : matches[0].match_status;

  return { ...scan, overallStatus, matches };
}

export function verifyMedicineMatch(db, { storeId, userId, matchId, status }) {
  if (!['verified', 'rejected'].includes(status)) {
    throw Object.assign(new Error('Status must be verified or rejected'), { statusCode: 400 });
  }
  const existing = db.prepare(`SELECT * FROM medicine_scan_matches WHERE id = ? AND store_id = ?`).get(matchId, storeId);
  if (!existing) throw Object.assign(new Error('Match record not found'), { statusCode: 404 });

  db.prepare(`
    UPDATE medicine_scan_matches
    SET pharmacist_verification_status = ?, verified_by = ?, verified_at = datetime('now')
    WHERE id = ? AND store_id = ?
  `).run(status, userId, matchId, storeId);

  logAudit(db, {
    storeId,
    userId,
    action: 'VERIFY_MEDICINE_MATCH',
    entityType: 'medicine_scan_match',
    entityId: matchId,
    details: { status, medicineId: existing.medicine_id },
  });

  return db.prepare(`SELECT * FROM medicine_scan_matches WHERE id = ?`).get(matchId);
}
