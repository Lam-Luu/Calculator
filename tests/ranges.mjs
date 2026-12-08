import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const plain = value => JSON.parse(JSON.stringify(value));

for (const file of ['../index.html', '../dist/index.html']) {
  const html = readFileSync(new URL(file, import.meta.url), 'utf8');
  const context = vm.createContext({});
  vm.runInContext(html.match(/<script id="calculator-engine">([\s\S]*?)<\/script>/)[1] + '\nthis.engine = Calculator;', context);
  const { parse, calculate, calculateWinnings } = context.engine;

  for (const region of ['central', 'north']) {
    test(`${file} ${region}: DEN/KEO includes both endpoints and supports compact input`, () => {
      for (const input of ['30 DEN 79 DD 10N', '30 KEO 79 DD 10N', '30 đến 79 dd 10n',
        '30 KÉO ĐẾN 79 DD 10 N', '30 keo den 79 dd 10', '30den79dd10n', '30keo79dd10N',
        '30kéođến79dd10n', '30 KÉO ĐẾN 79 DD 10N']) {
        const data = parse(input, region);
        assert.equal(data.warnings.length, 0, input);
        assert.equal(data.sums.dd, 500, input);
        assert.equal(data.entries.length, 100, input);
        assert.deepEqual(plain(data.entries.filter(entry => entry.subType === 'dau').map(entry => entry.number)),
          Array.from({ length: 50 }, (_, index) => String(index + 30)), input);
        assert.ok(data.entries.every(entry => entry.value === 10), input);
        assert.deepEqual(plain(calculate(data.sums, region).total), region === 'central'
          ? { initial: 833_333, payable: 710_000, profit: 123_333 }
          : { initial: 2_500_000, payable: 2_025_000, profit: 475_000 });
      }
    });

    test(`${file} ${region}: ranges keep leading zeros and reuse numbers across categories`, () => {
      for (const input of ['0 den 9 lo 2 dd 10N', '00 kéo đến 09 lo 2 dd 10']) {
        const data = parse(input, region);
        assert.equal(data.warnings.length, 0);
        assert.deepEqual(plain(data.entries.filter(entry => entry.category === 'lo').map(entry => entry.number)),
          ['00', '01', '02', '03', '04', '05', '06', '07', '08', '09']);
        assert.equal(data.sums.lo, 20);
        assert.equal(data.sums.dd, 100);
        assert.equal(data.entries.length, 30);
      }
      const single = parse('7 den 7 lo 0.5', region);
      assert.equal(single.warnings.length, 0);
      assert.equal(single.entries[0].number, '07');
      assert.equal(single.sums.lo, 0.5);
      const full = parse('00 den 99 lo 1', region);
      assert.equal(full.entries.length, 100);
      assert.equal(full.sums.lo, 100);
    });

    test(`${file} ${region}: repeated numbers still charge separately and wins use expanded numbers`, () => {
      const data = parse('30 den 32-31 dd 10N\n30 keo 32 dd 10', region);
      assert.equal(data.warnings.length, 0);
      assert.equal(data.sums.dd, 70);
      assert.equal(data.entries.filter(entry => entry.number === '31').length, 6);
      const won = new Map(data.entries.flatMap((entry, index) => entry.number === '31' ? [[index, 1]] : []));
      assert.equal(calculateWinnings(data.entries, won, region), region === 'central' ? 4_200_000 : 4_800_000);
    });

    test(`${file} ${region}: invalid ranges never fall back to charging the last number`, () => {
      for (const input of ['79 DEN 30 DD 10N', '30 DEN DD 10', '30 KEO 79', 'DEN 79 DD 10N',
        '30 den 100 dd 10', '100 den 30 lo 2', '000 den 09 dd 10', '1.5 den 9 lo 2',
        '30 den 79.5 dd 10', '30 den -79 dd 10', '30 den 40 den 50 dd 10',
        '79den30', '30den100', '30den', '30den40den', 'DEN', 'DEN79']) {
        const data = parse(input, region);
        assert.ok(data.warnings.length > 0, input);
        assert.equal(data.entries.length, 0, input);
        assert.equal(calculate(data.sums, region).total.initial, 0, input);
        const mixed = parse(input + '\n07 lo 2', region);
        assert.equal(mixed.entries.length, 1, input);
        assert.equal(mixed.entries[0].number, '07', input);
        assert.equal(mixed.sums.lo, 2, input);
      }
    });

    test(`${file} ${region}: N keeps DD units and separate đầu/đuôi amounts unchanged`, () => {
      for (const [input, canonical] of [
        ['07 dd 10N', '07 dd 10'], ['07dd0.5n', '07 dd 0.5'],
        ['07 đầu 10N đuôi 20n', '07 đầu 10 đuôi 20'],
        ['07 đuôi 20N đầu 10n', '07 đuôi 20 đầu 10']
      ]) {
        const data = parse(input, region);
        assert.equal(data.warnings.length, 0, input);
        assert.deepEqual(plain(data.sums), plain(parse(canonical, region).sums), input);
        assert.deepEqual(plain(data.entries), plain(parse(canonical, region).entries), input);
      }
      for (const input of ['07 dd 10Nonsense', '30 randomden 79 dd 10', '30 monkeyo 79 dd 10']) {
        assert.ok(parse(input, region).warnings.length, input);
      }
      const pair = parse('30-79 đá 10', region);
      assert.equal(pair.warnings.length, 0);
      assert.equal(pair.entries.length, 1);
      assert.equal(pair.entries[0].number, '30 - 79');
      assert.equal(pair.sums.da, 20);
    });
  }
}
