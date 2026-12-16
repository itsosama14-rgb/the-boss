import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOrganizationInsertPayload,
  buildOrganizationSettingsUpdatePayload,
  generateUuid,
  isUuid,
  mapOrganizationRow,
} from '../services/supabaseService';

test('Organization INSERT payload strictly matches live public.organizations columns', () => {
  const orgId = generateUuid();
  const ownerUid = generateUuid();
  assert.equal(isUuid(orgId), true);
  assert.equal(isUuid(ownerUid), true);

  const payload = buildOrganizationInsertPayload({
    orgId,
    name: '  متجر النخبة  ',
    baseCurrency: 'ILS',
    createdByUid: ownerUid,
    settings: {
      businessType: 'retail' as never,
      ownerEmail: 'owner@example.com',
      taxRate: 16,
      setupCompleted: true,
    },
  });

  assert.deepEqual(Object.keys(payload).sort(), ['base_currency', 'created_by', 'id', 'name', 'settings']);
  assert.equal(payload.name, 'متجر النخبة');
  assert.equal(payload.base_currency, 'ILS');
  assert.equal(payload.created_by, ownerUid);
  assert.equal('business_type' in payload, false);
  assert.equal('owner_id' in payload, false);
  assert.equal('owner_email' in payload, false);
  assert.equal('tax_rate' in payload, false);
  assert.equal('setup_completed' in payload, false);
  assert.equal('design_config' in payload, false);
  assert.equal('invoice_config' in payload, false);
});

test('Organization UPDATE payload merges settings cleanly without sending non-existent columns', () => {
  const updated = buildOrganizationSettingsUpdatePayload(
    {
      businessType: 'supermarket',
      taxRate: 16,
      ownerEmail: 'owner@example.com',
      collections: { stores: [{ id: 's1', name: 'Main' }] },
    },
    {
      name: 'متجر النخبة المحدث',
      businessType: 'electronics',
      taxRate: 14,
    },
  );

  assert.equal(updated.name, 'متجر النخبة المحدث');
  assert.equal(updated.settings.businessType, 'electronics');
  assert.equal(updated.settings.taxRate, 14);
  assert.equal(updated.settings.ownerEmail, 'owner@example.com');
  assert.deepEqual(updated.settings.collections, { stores: [{ id: 's1', name: 'Main' }] });
  assert.equal('business_type' in updated, false);
  assert.equal('tax_rate' in updated, false);
  assert.equal('design_config' in updated, false);
  assert.equal('invoice_config' in updated, false);
});

test('mapOrganizationRow supports both settings.businessType and optional top-level business_type column', () => {
  const fromSettings = mapOrganizationRow({
    id: '11111111-1111-4111-8111-111111111111',
    name: 'متجر 1',
    base_currency: 'USD',
    created_by: '22222222-2222-4222-8222-222222222222',
    settings: {
      businessType: 'pharmacy',
      ownerEmail: 'doc@example.com',
      taxRate: 10,
      setupCompleted: true,
    },
  });

  assert.equal(fromSettings.businessType, 'pharmacy');
  assert.equal(fromSettings.ownerId, '22222222-2222-4222-8222-222222222222');
  assert.equal(fromSettings.ownerEmail, 'doc@example.com');
  assert.equal(fromSettings.taxRate, 10);
  assert.equal(fromSettings.setupCompleted, true);

  const fromColumn = mapOrganizationRow({
    id: '11111111-1111-4111-8111-111111111111',
    name: 'متجر 2',
    base_currency: 'ILS',
    created_by: '22222222-2222-4222-8222-222222222222',
    business_type: 'restaurant',
    settings: { businessType: 'general' },
  });
  assert.equal(fromColumn.businessType, 'restaurant');
});
