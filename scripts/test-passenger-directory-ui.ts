import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  extractNoteWithoutPhone,
  extractPhoneFromNote,
} from '../src/components/PassengerDirectoryModal';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('Extracts phone numbers and completely hides phone digits from displayed secondary note', () => {
  assert.equal(extractPhoneFromNote('0984658462'), '0984658462');
  assert.equal(extractNoteWithoutPhone('0984658462'), null);

  assert.equal(
    extractPhoneFromNote('+84 984 658 462 · Khách VIP'),
    '+84 984 658 462'
  );
  assert.equal(
    extractNoteWithoutPhone('+84 984 658 462 · Khách VIP'),
    'Khách VIP'
  );

  assert.equal(
    extractPhoneFromNote('Khách sân bay - 0901.112.233'),
    '0901.112.233'
  );
  assert.equal(
    extractNoteWithoutPhone('Khách sân bay - 0901.112.233'),
    'Khách sân bay'
  );

  assert.equal(extractPhoneFromNote('Khách quen buổi sáng'), null);
  assert.equal(
    extractNoteWithoutPhone('Khách quen buổi sáng'),
    'Khách quen buổi sáng'
  );

  assert.equal(extractPhoneFromNote(undefined), null);
  assert.equal(extractNoteWithoutPhone(undefined), null);
});

test('PassengerDirectoryModal enforces 2-row icon-first contact layout and hides phone numbers as text', () => {
  const src = fs.readFileSync(
    path.resolve('src/components/PassengerDirectoryModal.tsx'),
    'utf8'
  );

  // Row 1: User icon + full non-truncated name + edit + delete icons
  assert.ok(src.includes('<IconUser'));
  assert.ok(src.includes('break-words min-w-0 flex-1'));
  assert.ok(src.includes('openEditDialog(entry)'));
  assert.ok(src.includes('<IconEdit'));
  assert.ok(src.includes('setDeletingEntry(entry)'));
  assert.ok(src.includes('<IconDelete'));

  // Row 2: Icon-driven info + Phone call icon without exposing phone digits in visible text/aria-label/title
  assert.ok(src.includes('secondaryNote = extractNoteWithoutPhone(entry.note)'));
  assert.ok(!src.includes('{entry.note}'), 'Must not render raw entry.note with phone numbers');
  assert.ok(!src.includes('Gọi điện cho ${phone}'), 'Must not expose phone digits in aria-label');
  assert.ok(!src.includes('title={`Gọi ${phone}`}'), 'Must not expose phone digits in title');
  assert.ok(src.includes('href={`tel:${telHref}`}'));
  assert.ok(src.includes('<IconPhone'));
  assert.ok(src.includes('<IconCar'));
  assert.ok(src.includes('<IconDollar'));
  assert.ok(src.includes('<IconFileText'));

  // Core CRUD & search/filter handlers preserved
  assert.ok(src.includes('handleQuickAdd'));
  assert.ok(src.includes('handleSaveEdit'));
  assert.ok(src.includes('handleConfirmDelete'));
  assert.ok(src.includes('handleQuickSelectEntry'));
  assert.ok(src.includes('setSearchQuery'));
});

console.log(`\nALL ${passed} PASSENGER DIRECTORY UI TESTS PASSED.`);
