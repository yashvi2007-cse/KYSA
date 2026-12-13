import { v4 as uuidv4 } from 'uuid';
import { withTransaction } from '../db/localDb.js';
import { logAudit } from '../utils/audit.js';

const ABBREVIATION_MAP = [
  { pattern: /\bOD\b|\bO\.D\./i, label: 'OD', meaning: 'Once daily' },
  { pattern: /\bBD\b|\bB\.D\.|\bBID\b/i, label: 'BD/BID', meaning: 'Twice daily (morning and evening)' },
  { pattern: /\bTDS\b|\bT\.D\.S\.|\bTID\b/i, label: 'TDS/TID', meaning: 'Three times daily' },
  { pattern: /\bQID\b|\bQ\.I\.D\./i, label: 'QID', meaning: 'Four times daily' },
  { pattern: /\bHS\b|\bH\.S\./i, label: 'HS', meaning: 'At bedtime' },
  { pattern: /\bAC\b|\bA\.C\./i, label: 'AC', meaning: 'Before meals' },
  { pattern: /\bPC\b|\bP\.C\./i, label: 'PC', meaning: 'After meals' },
  { pattern: /\bSOS\b|\bPRN\b/i, label: 'SOS/PRN', meaning: 'Only when needed (for symptoms)' },
  { pattern: /\bSTAT\b/i, label: 'STAT', meaning: 'Take immediately (single urgent dose)' },
];

const FORM_PREFIXES = [
  { pattern: /\bTab\.?\b/i, simple: 'Tablet' },
  { pattern: /\bCap\.?\b/i, simple: 'Capsule' },
  { pattern: /\bSyp\.?\b/i, simple: 'Syrup' },
  { pattern: /\bInj\.?\b/i, simple: 'Injection' },
  { pattern: /\bOint\.?\b/i, simple: 'Ointment' },
  { pattern: /\bDrops?\b/i, simple: 'Drops' },
];

export function parsePrescriptionText(rawText = '', baseOcrConfidence = 75) {
  const text = (rawText || '').trim();
  if (!text) {
    return {
      processingStatus: 'unclear',
      extractions: [{
        medicine_name: '',
        composition: '',
        strength: '',
        dosage_instructions: '',
        frequency: '',
        duration: '',
        quantity: '',
        other_instructions: '',
        simple_explanation: 'No legible text could be extracted from this prescription image.',
        uncertain_words: [],
        warnings: [
          'No legible text extracted. Please retake a clearer photo or enter details manually.',
          'Prescription is unclear. Contact the prescribing doctor before dispensing.',
        ],
        confidence_score: 0,
        field_confidences: { medicine_name: 0, strength: 0, frequency: 0, duration: 0 },
      }],
    };
  }

  // Split into candidate medication lines (ignore header lines like Dr., Date, Rx)
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 2 && !/^(dr\.?|date|rx|patient|age|sex|address|clinic)/i.test(l));

  const candidateLines = lines.length > 0 ? lines : [text];
  const extractions = candidateLines.slice(0, 10).map((line) => parseSingleLine(line, baseOcrConfidence));
  const anyUnclear = extractions.some((e) => e.confidence_score < 65 || e.warnings.length > 0);

  return {
    processingStatus: anyUnclear ? 'unclear' : 'processed',
    extractions,
  };
}

function parseSingleLine(line, baseOcrConfidence) {
  const uncertainWords = [];
  const warnings = [];

  // Detect explicit unclear markers or garbled OCR tokens
  const tokens = line.split(/\s+/);
  for (const tok of tokens) {
    if (/[?*~]{1,}|[^\x20-\x7E]/.test(tok) || (tok.length > 3 && /^[^aeiouAEIOU0-9]+$/.test(tok.replace(/[^a-zA-Z0-9]/g, '')))) {
      uncertainWords.push(tok);
    }
  }

  // Extract strength (e.g. 650mg, 500 mg, 5ml, 10mcg, 40mg/30mg)
  const strengthMatch = line.match(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)(?:\s*\/\s*\d+(?:\.\d+)?\s*(?:mg|ml))?/i);
  const strength = strengthMatch ? strengthMatch[0].trim() : '';

  // Extract duration (e.g. x 5 days, for 7d, 10 days, x5d)
  const durationMatch = line.match(/(?:x|for)?\s*\d+\s*(?:days?|d|weeks?|wks?|months?)\b/i);
  const duration = durationMatch ? durationMatch[0].replace(/^x\s*/i, '').trim() : '';

  // Extract quantity (e.g. #10, Qty 15, 10 tabs)
  const qtyMatch = line.match(/(?:#|qty[:\s]*)\d+\b|\b\d+\s*(?:tabs?|tablets?|caps?|capsules?|strips?|bottles?)\b/i);
  const quantity = qtyMatch ? qtyMatch[0].replace(/^#/, '').trim() : '';

  // Extract frequency & meal timing
  const freqParts = [];
  const simpleParts = [];
  for (const abbr of ABBREVIATION_MAP) {
    if (abbr.pattern.test(line)) {
      freqParts.push(abbr.label);
      simpleParts.push(abbr.meaning);
    }
  }
  const numericFreqMatch = line.match(/\b[01]-[01]-[01]\b/);
  if (numericFreqMatch) {
    freqParts.push(numericFreqMatch[0]);
    const [m, a, n] = numericFreqMatch[0].split('-').map(Number);
    const desc = [m ? `${m} morning` : null, a ? `${a} afternoon` : null, n ? `${n} night` : null].filter(Boolean).join(', ');
    simpleParts.push(`Take ${desc}`);
  }
  const frequency = freqParts.join(' ');

  // Extract dosage form
  let formLabel = '';
  for (const f of FORM_PREFIXES) {
    if (f.pattern.test(line)) {
      formLabel = f.simple;
      break;
    }
  }

  // Extract medicine name: strip strength, duration, frequency, quantity, and form prefix
  let nameCandidate = line
    .replace(/\b(?:Tab|Cap|Syp|Inj|Oint)\.?/gi, '')
    .replace(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)(?:\s*\/\s*\d+(?:\.\d+)?\s*(?:mg|ml))?/gi, '')
    .replace(/(?:x|for)?\s*\d+\s*(?:days?|d|weeks?|wks?|months?)\b/gi, '')
    .replace(/\b(?:OD|BD|BID|TDS|TID|QID|HS|AC|PC|SOS|PRN|STAT)\b\.?/gi, '')
    .replace(/\b[01]-[01]-[01]\b/g, '')
    .replace(/(?:#|qty[:\s]*)\d+\b/gi, '')
    .replace(/[?*~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Safety: never invent a medicine name if candidate is too short or unreadable
  const medicineName = nameCandidate.length >= 3 ? nameCandidate : '';

  // Composition if written in parentheses
  const compMatch = line.match(/\(([^)]+)\)/);
  const composition = compMatch ? compMatch[1].trim() : '';

  // Confidence scoring
  const medConf = medicineName ? (uncertainWords.length > 0 ? 55 : Math.min(95, baseOcrConfidence)) : 20;
  const strConf = strength ? Math.min(95, baseOcrConfidence) : 35;
  const freqConf = frequency ? Math.min(95, baseOcrConfidence) : 40;
  const durConf = duration ? Math.min(92, baseOcrConfidence) : 45;
  const overall = Math.round((medConf * 0.4 + strConf * 0.25 + freqConf * 0.2 + durConf * 0.15));

  if (!medicineName) {
    warnings.push('Medicine name could not be reliably read. Do not guess — verify original prescription or contact the prescribing doctor.');
  }
  if (!strength) {
    warnings.push('Strength not clearly detected. Confirm strength before dispensing.');
  }
  if (!frequency) {
    warnings.push('Dosage frequency unclear. Confirm schedule with the prescribing doctor.');
  }
  if (uncertainWords.length > 0) {
    warnings.push(`Uncertain OCR tokens detected (${uncertainWords.join(', ')}). Manual pharmacist verification required.`);
  }

  const dosageInstructions = [formLabel, strength, simpleParts.join('; ')].filter(Boolean).join(' • ');
  const simpleExplanation = medicineName
    ? `${formLabel ? formLabel + ' ' : ''}${medicineName}${strength ? ` (${strength})` : ''}: ${simpleParts.length > 0 ? simpleParts.join(', ') : 'Schedule unclear — verify with prescriber'}${duration ? ` for ${duration}` : ''}.`
    : 'Unclear handwriting — manual review or prescriber confirmation required.';

  return {
    medicine_name: medicineName,
    composition,
    strength,
    dosage_instructions: dosageInstructions,
    frequency,
    duration,
    quantity,
    other_instructions: '',
    simple_explanation: simpleExplanation,
    uncertain_words: uncertainWords,
    warnings,
    confidence_score: overall,
    field_confidences: {
      medicine_name: medConf,
      strength: strConf,
      frequency: freqConf,
      duration: durConf,
    },
  };
}

export function createPrescriptionScan(db, {
  storeId,
  userId,
  imagePath = '',
  extractedText = '',
  ocrEngine = 'tesseract',
  ocrConfidence = 75,
}) {
  const parsed = parsePrescriptionText(extractedText, Number(ocrConfidence) || 75);
  const scanId = uuidv4();
  const retentionDate = new Date(Date.now() + 90 * 86400000).toISOString();

  return withTransaction(db, () => {
    db.prepare(`
      INSERT INTO prescription_scans (id, store_id, uploaded_by, image_path, extracted_text, ocr_engine, processing_status, retention_expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(scanId, storeId, userId, imagePath, extractedText, ocrEngine, parsed.processingStatus, retentionDate);

    for (const ext of parsed.extractions) {
      db.prepare(`
        INSERT INTO prescription_extractions (
          id, store_id, prescription_scan_id, medicine_name, composition, strength,
          dosage_instructions, frequency, duration, quantity, other_instructions,
          simple_explanation, uncertain_words, warnings, confidence_score, verification_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
      `).run(
        uuidv4(), storeId, scanId, ext.medicine_name, ext.composition, ext.strength,
        ext.dosage_instructions, ext.frequency, ext.duration, ext.quantity, ext.other_instructions,
        ext.simple_explanation, JSON.stringify(ext.uncertain_words), JSON.stringify(ext.warnings), ext.confidence_score
      );
    }

    logAudit(db, {
      storeId,
      userId,
      action: 'CREATE_PRESCRIPTION_SCAN',
      entityType: 'prescription_scan',
      entityId: scanId,
      details: { processingStatus: parsed.processingStatus, extractionCount: parsed.extractions.length },
    });

    return getPrescriptionScanById(db, storeId, scanId);
  });
}

export function getPrescriptionScanById(db, storeId, scanId) {
  const scan = db.prepare(`SELECT * FROM prescription_scans WHERE id = ? AND store_id = ?`).get(scanId, storeId);
  if (!scan) return null;
  const extractions = db.prepare(`SELECT * FROM prescription_extractions WHERE prescription_scan_id = ? AND store_id = ?`).all(scanId, storeId)
    .map((e) => ({
      ...e,
      uncertain_words: JSON.parse(e.uncertain_words || '[]'),
      warnings: JSON.parse(e.warnings || '[]'),
    }));
  return { ...scan, extractions };
}

export function verifyPrescriptionExtraction(db, { storeId, userId, extractionId, updates = {}, status = 'confirmed' }) {
  if (!['edited', 'confirmed', 'doctor_clarification_needed'].includes(status)) {
    throw Object.assign(new Error('Invalid verification status'), { statusCode: 400 });
  }
  const existing = db.prepare(`SELECT * FROM prescription_extractions WHERE id = ? AND store_id = ?`).get(extractionId, storeId);
  if (!existing) {
    throw Object.assign(new Error('Prescription extraction not found'), { statusCode: 404 });
  }

  return withTransaction(db, () => {
    db.prepare(`
      UPDATE prescription_extractions SET
        medicine_name = COALESCE(?, medicine_name),
        composition = COALESCE(?, composition),
        strength = COALESCE(?, strength),
        dosage_instructions = COALESCE(?, dosage_instructions),
        frequency = COALESCE(?, frequency),
        duration = COALESCE(?, duration),
        quantity = COALESCE(?, quantity),
        other_instructions = COALESCE(?, other_instructions),
        simple_explanation = COALESCE(?, simple_explanation),
        verification_status = ?,
        verified_by = ?,
        verified_at = datetime('now')
      WHERE id = ? AND store_id = ?
    `).run(
      updates.medicine_name ?? null,
      updates.composition ?? null,
      updates.strength ?? null,
      updates.dosage_instructions ?? null,
      updates.frequency ?? null,
      updates.duration ?? null,
      updates.quantity ?? null,
      updates.other_instructions ?? null,
      updates.simple_explanation ?? null,
      status,
      userId,
      extractionId,
      storeId
    );

    logAudit(db, {
      storeId,
      userId,
      action: 'VERIFY_PRESCRIPTION_EXTRACTION',
      entityType: 'prescription_extraction',
      entityId: extractionId,
      details: { status, medicine_name: updates.medicine_name || existing.medicine_name },
    });

    return db.prepare(`SELECT * FROM prescription_extractions WHERE id = ?`).get(extractionId);
  });
}
