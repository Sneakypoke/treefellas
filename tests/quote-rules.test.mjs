// Pure rules for the quote form. Run with: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = { window: {}, console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js', 'content.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js', 'quote.js'), 'utf8'), ctx);
const rules = ctx.window.TFQuote.rules;

test('validateName needs 2 or more characters after trim', () => {
  assert.equal(rules.validateName('A'), false);
  assert.equal(rules.validateName('Al'), true);
  assert.equal(rules.validateName('  Al  '), true);
  assert.equal(rules.validateName('   '), false);
});

test('normaliseNumber strips spaces, hyphens and brackets and stays a string', () => {
  const n = rules.normaliseNumber('(082) 123-4567');
  assert.equal(typeof n, 'string');
  assert.equal(n, '0821234567');
});

test('validateNumber accepts +27 or 0 plus exactly nine digits', () => {
  assert.equal(rules.validateNumber('082 123 4567'), true);
  assert.equal(rules.validateNumber('+27 82 123 4567'), true);
  assert.equal(rules.validateNumber('+27821234567'), true);
  assert.equal(rules.validateNumber('0821234567'), true);
  assert.equal(rules.validateNumber('082 123 456'), false);
  assert.equal(rules.validateNumber('27821234567'), false);
  assert.equal(rules.validateNumber('0821234567x'), false);
  assert.equal(rules.validateNumber(''), false);
});

test('validateSuburb needs 2 or more characters', () => {
  assert.equal(rules.validateSuburb('F'), false);
  assert.equal(rules.validateSuburb('Fo'), true);
});

test('validateServices needs at least one', () => {
  assert.equal(rules.validateServices([]), false);
  assert.equal(rules.validateServices(['Tree felling']), true);
});

test('validateJob needs 10 or more characters after trim', () => {
  assert.equal(rules.validateJob('123456789'), false);
  assert.equal(rules.validateJob('1234567890'), true);
  assert.equal(rules.validateJob('   12345678   '), false);
});

test('canAddPhoto caps at 6', () => {
  assert.equal(rules.canAddPhoto(5), true);
  assert.equal(rules.canAddPhoto(6), false);
});

test('isImageFile accepts image types and photo extensions only', () => {
  assert.equal(rules.isImageFile({ name: 'a.heic', type: '' }), true);
  assert.equal(rules.isImageFile({ name: 'x.JPG', type: 'image/jpeg' }), true);
  assert.equal(rules.isImageFile({ name: 'notes.txt', type: 'text/plain' }), false);
});

test('firstName returns the first word of the trimmed name', () => {
  assert.equal(rules.firstName('  Sipho Dlamini '), 'Sipho');
});

test('servicesText joins with a comma and a space', () => {
  assert.equal(rules.servicesText(['Tree felling', 'Stump removal']), 'Tree felling, Stump removal');
});

test('photoLine is empty for 0, the one-photo string for 1 and fills {n} otherwise', () => {
  const one = '1 photo shared with Albie.';
  const many = '{n} photos shared with Albie.';
  assert.equal(rules.photoLine(0, one, many), '');
  assert.equal(rules.photoLine(1, one, many), one);
  assert.equal(rules.photoLine(3, one, many), '3 photos shared with Albie.');
});

test('valuesFrom keeps the number exactly as typed and markup as plain text', () => {
  const v = rules.valuesFrom({
    visitor: '<img src=x onerror=alert(1)>',
    number: ' 082 123 4567 ',
    suburb: 'Fourways',
    services: ['Tree felling', 'Stump removal'],
    description: 'Two blue gums.',
    photoCount: 3
  });
  assert.equal(v.visitor, '<img src=x onerror=alert(1)>');
  assert.equal(v.firstName, '<img');
  assert.equal(v.number, '082 123 4567');
  assert.equal(typeof v.number, 'string');
  assert.equal(v.suburb, 'Fourways');
  assert.equal(v.services, 'Tree felling, Stump removal');
  assert.equal(v.description, 'Two blue gums.');
  assert.equal(v.n, '3');
});

test('a leading zero survives a round trip through valuesFrom', () => {
  const v = rules.valuesFrom({ visitor: 'Lee', number: '0821234567', suburb: 'Irene', services: [], description: 'x', photoCount: 0 });
  assert.equal(v.number, '0821234567');
});

test('photoHint shows the empty hint at 0 and the filled hint with {n} otherwise', () => {
  const empty = 'Up to 6 photos. Albie gets a link to them with your request.';
  const filled = '{n} of 6 photos added.';
  assert.equal(rules.photoHint(0, empty, filled), empty);
  assert.equal(rules.photoHint(3, empty, filled), '3 of 6 photos added.');
  assert.equal(rules.photoHint(6, empty, filled), '6 of 6 photos added.');
});

test('planAdd takes images in order and stops at the cap of 6', () => {
  const img = (n) => ({ name: n + '.jpg', type: 'image/jpeg' });
  const four = [img('a'), img('b'), img('c'), img('d')];
  const r = rules.planAdd(four, 3);
  assert.equal(r.accepted.length, 3);
  assert.equal(r.tooMany, true);
  assert.equal(r.wrongType, false);
  const r0 = rules.planAdd([img('a'), img('b'), img('c')], 0);
  assert.equal(r0.accepted.length, 3);
  assert.equal(r0.tooMany, false);
  const seven = [1, 2, 3, 4, 5, 6, 7].map((n) => img('p' + n));
  const r7 = rules.planAdd(seven, 0);
  assert.equal(r7.accepted.length, 6);
  assert.equal(r7.tooMany, true);
});

test('planAdd refuses non-images without using up the cap', () => {
  const r = rules.planAdd([{ name: 'notes.txt', type: 'text/plain' }, { name: 'a.heic', type: '' }], 5);
  assert.equal(r.accepted.length, 1);
  assert.equal(r.wrongType, true);
  assert.equal(r.tooMany, false);
});

test('photoLine reports 6 photos and 1 photo correctly', () => {
  const one = '1 photo shared with Albie.';
  const many = '{n} photos shared with Albie.';
  assert.equal(rules.photoLine(6, one, many), '6 photos shared with Albie.');
  assert.equal(rules.photoLine(1, one, many), one);
});
