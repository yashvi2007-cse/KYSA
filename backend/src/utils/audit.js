import { v4 as uuidv4 } from 'uuid';

export function logAudit(db, { storeId, userId, action, entityType, entityId = null, details = {} }) {
  db.prepare(`
    INSERT INTO audit_logs (id, store_id, user_id, action, entity_type, entity_id, details)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(uuidv4(), storeId, userId || null, action, entityType, entityId, JSON.stringify(details));
}

export function logStockMovement(db, {
  storeId,
  medicineId,
  batchId = null,
  movementType,
  quantityChange,
  referenceType = null,
  referenceId = null,
  notes = '',
  createdBy = null,
}) {
  db.prepare(`
    INSERT INTO stock_movements (
      id, store_id, medicine_id, batch_id, movement_type,
      quantity_change, reference_type, reference_id, notes, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    uuidv4(),
    storeId,
    medicineId,
    batchId,
    movementType,
    quantityChange,
    referenceType,
    referenceId,
    notes,
    createdBy
  );
}
