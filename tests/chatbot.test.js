// Tests for the assistant brain (src/chatbot.js). Pure logic only: no DOM.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  answer,
  findCodeTokens,
  findFaq,
  chatStatusLabel,
  MAX_CHAT_CODES,
} from '../src/chatbot.js';

test('a valid CIN gets a code reply with a valid entry', () => {
  const reply = answer('L17110MH1973PLC019786');
  assert.equal(reply.intent, 'code');
  assert.equal(reply.entries.length, 1);
  assert.equal(reply.entries[0].status, 'valid');
  assert.match(reply.entries[0].summary, /Listed public limited company/);
});

test('a wrong state code gets a code reply with an invalid entry and follow-ups', () => {
  const reply = answer('L17110XX1973PLC019786');
  assert.equal(reply.intent, 'code');
  assert.equal(reply.entries[0].status, 'invalid');
  assert.ok(reply.entries[0].errors.length > 0);
  assert.ok(reply.followUps.some((f) => f.id === 'valid'));
});

test('an LLPIN is checked as an LLPIN', () => {
  const reply = answer('AAB-9032');
  assert.equal(reply.intent, 'code');
  assert.equal(reply.entries[0].status, 'valid');
  assert.equal(reply.entries[0].kind, 'llpin');
});

test('a missing LLMIN hyphen is fixed by a suggestion', () => {
  const reply = answer('AAB9032');
  assert.equal(reply.intent, 'code');
  assert.equal(reply.entries[0].status, 'invalid');
  assert.equal(reply.entries[0].suggestion, 'AAB-9032');
});

test('codes are pulled out of a longer message', () => {
  const tokens = findCodeTokens('L17110MH1973PLC019786 Reliance Industries Ltd');
  assert.deepEqual(tokens, ['L17110MH1973PLC019786']);
  const two = findCodeTokens('L17110MH1973PLC019786 AAB-9032');
  assert.equal(two.length, 2);
  assert.deepEqual(findCodeTokens('Reliance Industries Ltd'), []);
});

test('common questions are matched to a FAQ', () => {
  const reply = answer('What makes a CIN valid?');
  assert.equal(reply.intent, 'faq');
  assert.equal(reply.faqId, 'valid');
  assert.ok(reply.paragraphs.length > 0);
  assert.ok(reply.bullets.length > 0);

  const privacy = answer('Is my data sent to a server?');
  assert.equal(privacy.faqId, 'privacy');

  const exists = answer('Does this confirm the company actually exists?');
  assert.equal(exists.faqId, 'exists');
  assert.equal(exists.link.label, 'Search MCA master data');

  const limits = answer('How many codes can I check at once?');
  assert.equal(limits.faqId, 'limits');
});

test('findFaq needs a minimum score', () => {
  assert.equal(findFaq('random words'), null);
  assert.ok(findFaq('how do I read a CIN?'));
});

test('greetings, thanks and help have their own intents', () => {
  assert.equal(answer('hello').intent, 'greeting');
  assert.equal(answer('hi').intent, 'greeting');
  assert.equal(answer('thanks').intent, 'thanks');
  assert.equal(answer('what can you do?').intent, 'help');
  assert.equal(answer('tell me about quantum physics').intent, 'fallback');
  assert.ok(answer('tell me about quantum physics').followUps.length > 0);
});

test('forcing a FAQ id answers that FAQ regardless of wording', () => {
  const reply = answer('random words', { faqId: 'llpin' });
  assert.equal(reply.intent, 'faq');
  assert.equal(reply.faqId, 'llpin');
});

test('more than MAX_CHAT_CODES codes are truncated', () => {
  const tokens = [];
  for (let i = 0; i < MAX_CHAT_CODES + 3; i += 1) {
    tokens.push(`L17110MH1973PLC01${String(i).padStart(2, '0')}`);
  }
  const reply = answer(tokens.join(' '));
  assert.equal(reply.intent, 'code');
  assert.equal(reply.truncated, true);
  assert.equal(reply.total, MAX_CHAT_CODES);
  assert.equal(reply.codes.length, MAX_CHAT_CODES);
  assert.match(reply.lead, /Showing the first/);
});

test('chatStatusLabel maps entry statuses', () => {
  assert.equal(chatStatusLabel({ status: 'valid' }), 'Valid');
  assert.equal(chatStatusLabel({ status: 'invalid' }), 'Needs fixing');
  assert.equal(chatStatusLabel({ status: 'other', otherType: 'pan' }), 'Looks like a PAN');
  assert.equal(chatStatusLabel({ status: 'other', otherType: 'gstin' }), 'Looks like a GSTIN');
  assert.equal(chatStatusLabel({ status: 'other', otherType: 'din' }), 'Looks like a DIN');
  assert.equal(chatStatusLabel({ status: 'other', otherType: 'multiple' }), 'More than one ID');
  assert.equal(chatStatusLabel({ status: 'other', otherType: 'unknown' }), 'Not a CIN or LLPIN');
});
