import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('Wi-Fi: гость входит к хозяину, играет и выходит', async () => {
  // Две копии модуля — два телефона; доставка напрямую.
  const H = await import('../client/lan.js?host'), hostEar = globalThis.onCapyNet;
  const G = await import('../client/lan.js?guest'), guestEar = globalThis.onCapyNet;
  const hb = { host: () => '10.0.0.1', sendTo: (cid, m) => guestEar('msg', 0, m), stopHost: () => guestEar('disconnected', 0, '') };
  const gb = { join: () => guestEar('connected', 0, ''), send: (m) => hostEar('msg', 1, m), leave: () => hostEar('close', 1, '') };
  const got = []; let lost = '', lost2 = '';
  const h = H.hostLan('Аня', () => {}, () => {}, hb);
  queueMicrotask(() => {});
  const g = G.joinLan('Боря', '10.0.0.1', (m) => got.push(m), (w) => { lost = w; }, gb);
  h.tick(0.2);
  assert.equal(got.find((m) => m.t === 'hi').id, 'g1');
  const s = got.filter((m) => m.t === 's').pop();
  assert.ok(s.me.alive); assert.equal(s.ag, undefined);
  g.send({ t: 'buy', item: 'hand' }); h.tick(0.1);
  assert.equal(got.filter((m) => m.t === 's').pop().me.money, 100);
  hostEar('msg', 1, 'мусор');
  g.close(); assert.equal(h.room.humans().length, 1); assert.equal(lost, '');
  G.joinLan('Боря', 'x', () => {}, (w) => { lost2 = w; }, gb); h.close();
  assert.match(lost2, /Хозяин/);
});

test('LanNet.java: настоящие сокеты, доставка в обе стороны, выход гостя', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lan-'));
  try {
    writeFileSync(join(dir, 'T.java'), `import app.capybara.LanNet; import java.util.concurrent.*;
      public class T { public static void main(String[] a) throws Exception {
        final BlockingQueue<String> h = new LinkedBlockingQueue<>(), g = new LinkedBlockingQueue<>();
        LanNet H = new LanNet((k, c, d) -> h.add(k + c + d)), G = new LanNet((k, c, d) -> g.add(k + c + d));
        H.host("Аня"); G.join("127.0.0.1");
        System.out.println(g.poll(5, TimeUnit.SECONDS)); System.out.println(h.poll(5, TimeUnit.SECONDS));
        G.send("привет"); System.out.println(h.poll(5, TimeUnit.SECONDS));
        H.sendTo(1, "ответ"); System.out.println(g.poll(5, TimeUnit.SECONDS));
        G.leave(); System.out.println(h.poll(5, TimeUnit.SECONDS)); H.stopHost(); System.exit(0); } }`);
    execFileSync('javac', ['-nowarn', '-encoding', 'UTF-8', '-d', dir, 'android/src/app/capybara/LanNet.java', join(dir, 'T.java')], { stdio: 'pipe' });
    const out = execFileSync('java', ['-Dstdout.encoding=UTF-8', '-cp', dir, 'T'], { timeout: 30000 }).toString().trim().split('\n');
    assert.deepEqual(out, ['connected0127.0.0.1', 'open1127.0.0.1', 'msg1привет', 'msg0ответ', 'close1']);
  } finally { rmSync(dir, { recursive: true }); }
});
