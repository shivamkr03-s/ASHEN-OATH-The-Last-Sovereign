import test from 'node:test';
import assert from 'node:assert/strict';
import { DialogueEngine } from './dialogueEngine';

test('one-shot dialogue plays once and prevents repeat unless forced', () => {
  const de = new DialogueEngine('en');
  const first = de.trigger('boss_last_sovereign');
  assert.ok(first);
  assert.equal(first.speaker, 'The Last Sovereign');
  assert.equal(de.hasHeard('boss_last_sovereign'), true);

  de.clear();
  const repeat = de.trigger('boss_last_sovereign');
  assert.equal(repeat, null);

  const forced = de.trigger('boss_last_sovereign', true);
  assert.ok(forced);
});

test('higher priority dialogue interrupts lower and lower queues behind higher', () => {
  const de = new DialogueEngine('en');
  const npc = de.trigger('blacksmith_greet');
  assert.ok(npc);

  const boss = de.trigger('boss_iron_colossus');
  assert.ok(boss);
  assert.equal(de.active?.id, 'boss_iron_colossus');

  const queued = de.trigger('wanderer_vow');
  assert.equal(queued, null);
  assert.equal(de.queue.length, 1);
  assert.equal(de.queue[0].id, 'wanderer_vow');
});

test('Hindi localization resolves Hindi subtitle text and tracks history', () => {
  const de = new DialogueEngine('hi');
  const line = de.trigger('intro_04_lyra');
  assert.ok(line);
  assert.match(line.text, /उठो/);
  assert.ok(line.audioUrl.endsWith('.mp3'));
  assert.equal(de.history.length, 1);
});

test('tick advances subtitle and dequeues next line after duration', () => {
  const de = new DialogueEngine('en');
  de.trigger('intro_04_lyra');
  const dur = de.active!.durationSec;
  de.queue.push(de.buildActive('wanderer_vow')!);

  assert.equal(de.tick(dur * 0.5), null);
  const next = de.tick(dur);
  assert.ok(next);
  assert.equal(next.id, 'wanderer_vow');
});
