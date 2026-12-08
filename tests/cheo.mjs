import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/lottery.json', import.meta.url), 'utf8'));
const plain = value => JSON.parse(JSON.stringify(value));
const settle = () => new Promise(resolve => setImmediate(resolve));

function drawWith(region, suffixes) {
  const draw = structuredClone(fixture[region][0]);
  for (const numbers of Object.values(draw.prizes)) numbers.fill('1'.repeat(numbers[0].length));
  const slots = Object.values(draw.prizes).flatMap(numbers => numbers.map((_, index) => [numbers, index]));
  suffixes.forEach((suffix, index) => {
    const [numbers, slot] = slots[index];
    numbers[slot] = suffix.padStart(numbers[slot].length, '1');
  });
  return draw;
}

function createUI(html, extra = {}) {
  const element = (dataset = {}) => ({ dataset, value: '', textContent: '', innerHTML: '', checked: false, hidden: false,
    attributes: {}, handlers: {}, classList: { add() {}, remove() {}, contains() { return false; } },
    focus() {}, blur() {}, scrollIntoView() {}, setAttribute(key, value) { this.attributes[key] = value; },
    addEventListener(type, handler) { this.handlers[type] = handler; }
  });
  const nodes = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(match => [match[1], element()]));
  for (const category of ['lo', 'dd', 'da', 'three', 'cheo', 'cheo4']) {
    for (const prefix of ['win', 'detail-win', 'net']) nodes.set(`${prefix}-${category}-val`, element());
  }
  const regions = ['central', 'north'].map(region => element({ region }));
  const filters = ['all', 'dd', 'lo', 'da', 'cheo', 'cheo4', 'three'].map(filter => element({ filter }));
  const document = {
    getElementById(id) { assert.ok(nodes.has(id), 'Missing element: ' + id); return nodes.get(id); },
    querySelectorAll(selector) { return selector === '[data-region]' ? regions : filters; },
    querySelector() { return element(); }
  };
  const context = vm.createContext({ document, window: { matchMedia: () => ({ matches: false }) },
    setTimeout: () => 1, clearTimeout() {}, ...extra });
  for (const script of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)) vm.runInContext(script[1], context);
  return {
    nodes,
    click: id => nodes.get(id).handlers.click(),
    switchRegion: key => regions[key === 'central' ? 0 : 1].handlers.click(),
    calculate(message) { nodes.get('message').value = message; nodes.get('calculate').handlers.click(); },
    filter(key) { filters.find(filter => filter.dataset.filter === key).handlers.click(); },
    win(index, value) {
      const target = { dataset: { index }, value: String(value), classList: { contains: () => true, add() {}, remove() {} }, closest: () => null };
      nodes.get('detail-body').handlers.input({ target });
      nodes.get('detail-body').handlers.change({ target });
    },
    amount(id) { return Number(nodes.get(id).innerHTML.replace(/<[^>]*>/g, '').replace(/[^\d-]/g, '')); },
    rows: () => [...nodes.get('detail-body').innerHTML.matchAll(/class="win-input[^>]*value="([^"]*)"/g)].map(match => Number(match[1]) || 0)
  };
}

for (const file of ['../index.html', '../dist/index.html']) {
  const html = readFileSync(new URL(file, import.meta.url), 'utf8');
  const context = vm.createContext({});
  vm.runInContext(html.match(/<script id="calculator-engine">([\s\S]*?)<\/script>/)[1] + '\nthis.engine = Calculator;', context);
  const { parse, calculate, getWinAmount, calculateWinnings, detectWins, resolveWins } = context.engine;

  test(`${file}: range input reaches the overview, details and editable wins in both regions`, () => {
    const ui = createUI(html);
    for (const [region, win, net] of [['central', 700_000, -10_000], ['north', 800_000, -1_225_000]]) {
      ui.switchRegion(region);
      ui.calculate('30 DEN 79 DD 10N');
      assert.equal(ui.nodes.get('warnings').hidden, true);
      assert.equal(ui.rows().length, 100);
      assert.match(ui.nodes.get('entry-count').textContent, /^100 /);
      ui.win(98, 1);
      assert.equal(ui.amount('win-dd-val'), win);
      assert.equal(ui.amount('net-dd-val'), net);
      assert.equal(ui.amount('net-result-val'), net);
    }
  });

  test(`${file}: overview updates every category and total when wins are edited`, () => {
    const ui = createUI(html);
    for (const [message, category, index, win, net] of [
      ['07 lo 2', 'lo', 0, 140_000, 114_000],
      ['08 dd 3', 'dd', 0, 210_000, 205_740],
      ['24-42 đá 4', 'da', 0, 2_000_000, 1_904_000],
      ['091 lo 5', 'three', 0, 2_500_000, 2_440_000],
      ['45-54-65 chéo 1', 'cheo', 3, 1_500_000, 1_428_000],
      ['15-51-20-02 chéo 2', 'cheo4', 6, 4_000_000, 3_712_000]
    ]) {
      ui.calculate(message);
      ui.win(index, 1);
      assert.equal(ui.amount(`win-${category}-val`), win, category);
      assert.equal(ui.amount(`detail-win-${category}-val`), win, category);
      assert.equal(ui.amount(`net-${category}-val`), net, category);
      assert.equal(ui.amount('win-total-val'), win, category);
      assert.equal(ui.amount('net-result-val'), net, category);
      ui.click('clear');
    }
  });

  test(`${file}: category details start collapsed and keep the chosen state after recalculation`, () => {
    const ui = createUI(html);
    const detailsTag = () => ui.nodes.get('cards').innerHTML.match(/<details class="category-details"[^>]*>/)[0];
    assert.doesNotMatch(detailsTag(), /\sopen(?:\s|>)/);
    ui.nodes.get('cards').handlers.toggle({ target: { id: 'category-details', open: true } });
    ui.calculate('07 lo 2');
    assert.match(detailsTag(), /\sopen>/);
    ui.win(0, 1);
    assert.match(detailsTag(), /\sopen>/);
    ui.nodes.get('cards').handlers.toggle({ target: { id: 'category-details', open: false } });
    ui.calculate('08 dd 3');
    assert.doesNotMatch(detailsTag(), /\sopen(?:\s|>)/);
  });

  test(`${file}: pending overview keeps unknown results separate from manual wins`, () => {
    const ui = createUI(html);
    ui.nodes.get('auto-enabled').checked = true;
    ui.calculate('07 lo 2');
    assert.equal(ui.nodes.get('win-lo-val').innerHTML, '—');
    assert.equal(ui.nodes.get('net-lo-val').innerHTML, '—');
    assert.equal(ui.nodes.get('net-result-val').innerHTML, '—');
    assert.equal(ui.nodes.get('summary-status').dataset.state, 'pending');
    ui.win(0, 1);
    assert.equal(ui.amount('win-lo-val'), 140_000);
    assert.equal(ui.nodes.get('net-lo-val').innerHTML, '—');
    ui.win(0, 0);
    assert.equal(ui.amount('win-lo-val'), 0);
    assert.equal(ui.nodes.get('net-result-val').innerHTML, '—');
  });

  test(`${file}: known Vietnamese keyword typos match canonical bets without changing numbers or stakes`, () => {
    for (const region of ['central', 'north']) {
      for (const [variants, canonical] of [
        [['chéoo', 'chéu', 'CHÉOO', 'chẽo', 'cheeo', 'ceho', 'choe', 'cheos'], 'chéo'],
        [['đáa', 'daa', 'đà', 'dda'], 'đá'], [['lôo', 'loo', 'lỗ', 'llo'], 'lo'],
        [['đầu đui', 'dầu đuối', 'ddau dduoi'], 'dd'],
        [['đầuu', 'ddau'], 'đầu'], [['đuôii', 'duooi'], 'đuôi']
      ]) {
        const numbers = canonical === 'chéo' ? '00-01-02-03' : canonical === 'đá' ? '00-01' : '00';
        for (const variant of variants) {
          const expected = parse(`${numbers} ${canonical} 0.5`, region);
          const actual = parse(`${numbers} ${variant} 0.5`, region);
          assert.equal(actual.warnings.length, 0, variant);
          assert.deepEqual(plain(actual.sums), plain(expected.sums), variant);
          assert.deepEqual(plain(actual.entries.map(e => [e.number, e.category, e.value])), plain(expected.entries.map(e => [e.number, e.category, e.value])), variant);
        }
      }
      for (const text of ['00-01-02 acheo 2', '00 love 2', '00 solo 2', '00-01 đáa -2', '00-01-02 chéoo -2']) {
        const data = parse(text, region);
        assert.equal(data.entries.length, 0, text);
        assert.ok(data.warnings.length, text);
      }
    }
  });

  test(`${file}: ordinary stone displays 20 charge points and retains 10 winning points`, () => {
    for (const region of ['central', 'north']) {
      const data = parse('45-54 đá 10', region);
      assert.equal(data.entries.length, 1);
      assert.equal(data.entries[0].stakePoints, 20);
      assert.equal(data.entries[0].value, 10);
      assert.equal(data.sums.da, 20);
      assert.equal(calculateWinnings(data.entries, [0], region), region === 'central' ? 5_000_000 : 6_000_000);
    }
  });

  test(`${file}: cross aliases expand exactly three pairs and charge only the cross table`, () => {
    for (const input of ['45-54-65 chéo 10', '45,54,65 CHEO 10', '45 54 65CHÉO10']) {
      for (const region of ['central', 'north']) {
        const data = parse(input, region);
        assert.equal(data.warnings.length, 0);
        assert.deepEqual(plain(data.entries.map(entry => [entry.number, entry.category, entry.value, entry.stakePoints])), [
          ['45 - 54', 'da', 10, 20], ['54 - 65', 'da', 10, 20], ['45 - 65', 'da', 10, 20], ['45 - 54 - 65', 'cheo', 30, 60]
        ]);
        assert.equal(data.sums.da, 0);
        assert.equal(data.sums.cheo, 60);
        const result = calculate(data.sums, region);
        assert.deepEqual(plain(result.da), { initial: 0, payable: 0, profit: 0 });
        assert.deepEqual(plain(result.cheo), region === 'central'
          ? { initial: 810_000, payable: 720_000, profit: 90_000 }
          : { initial: 1_380_000, payable: 1_200_000, profit: 180_000 });
        assert.deepEqual(plain(result.total), plain(result.cheo));
      }
    }
  });

  test(`${file}: each partial pair wins at the ordinary rate; full cross never pays twice`, () => {
    for (const region of ['central', 'north']) {
      const data = parse('45-54-65 chéo 10', region);
      const pairWin = region === 'central' ? 5_000_000 : 6_000_000;
      for (const [numbers, expected] of [
        [[], [0, 0, 0, 0]], [['45'], [0, 0, 0, 0]], [['45', '54'], [1, 0, 0, 0]],
        [['65', '54'], [0, 1, 0, 0]], [['45', '65'], [0, 0, 1, 0]],
        [['45', '54', '65'], [0, 0, 0, 1]], [['45', '45', '54', '65', '65'], [0, 0, 0, 1]]
      ]) {
        const counts = detectWins(data.entries, [drawWith(region, numbers)], region);
        assert.deepEqual(plain(counts), expected);
        const selection = new Map(counts.map((count, index) => [index, count]));
        assert.equal(calculateWinnings(data.entries, selection, region), expected[3] ? pairWin * 3 : expected.slice(0, 3).reduce((a, b) => a + b, 0) * pairWin);
      }
      for (const selection of [[0, 1, 2], [0, 1, 2, 3], new Set([0, 1, 2, 3]), { 0: 1, 1: 1, 2: 1, 3: 1 }, new Map([[0, 1], [1, 1], [2, 1], [3, 1]])]) {
        assert.equal(calculateWinnings(data.entries, selection, region), pairWin * 3);
        assert.deepEqual(plain([...resolveWins(data.entries, selection)]), [[3, 1]]);
      }
      assert.equal(getWinAmount(data.entries[3], region, 2), pairWin * 6);
    }
  });

  test(`${file}: groups, duplicate messages, ordinary stone and zero/decimal points remain independent`, () => {
    for (const region of ['central', 'north']) {
      const data = parse('45-54-65 chéo 10\n45-54 đá 10\n45-54-65 chéo 10\n00-01-02 chéo 0.5\n11-22-33 chéo 0', region);
      assert.equal(data.warnings.length, 0);
      assert.equal(data.sums.cheo, 123);
      assert.equal(data.sums.da, 20);
      const selected = data.entries.map((_, index) => index);
      const baseWin = region === 'central' ? 500_000 : 600_000;
      assert.equal(calculateWinnings(data.entries, selected, region), Math.round(71.5 * baseWin));
      const results = calculate(data.sums, region);
      for (const field of ['initial', 'payable', 'profit']) assert.equal(results.total[field], results.cheo[field] + results.da[field]);
      const splitDraws = [drawWith(region, ['45']), { ...drawWith(region, ['54', '65']), station: 'Other' }];
      assert.deepEqual(plain(detectWins(parse('45-54-65 chéo 10', region).entries, splitDraws, region)), [0, 1, 0, 0]);
    }
  });

  test(`${file}: invalid cross groups or excessive totals are rejected without losing valid bets`, () => {
    for (const input of ['45-54 chéo 10', '45-54-65-66-77 chéo 10', '45-45-65 chéo 10', '15-51-20-20 chéo 2', '015-51-20-02 chéo 2', '045-54-65 chéo 10', '45-54-65 chéo -10', '45-54-65 chéo', '45-54-65 chéo 200000000', '15-51-20-02 chéo 100000000']) {
      const data = parse(input + '\n07 lo 2');
      assert.ok(data.warnings.length > 0, input);
      assert.equal(data.entries.length, 1, input);
      assert.equal(data.sums.cheo || 0, 0);
      assert.equal(data.sums.lo, 2);
    }
    const data = parse('45-54-65 chéo 100000000\n11-22-33 chéo 100000000');
    assert.equal(data.entries.length, 4);
    assert.equal(data.sums.cheo, 600000000);
    assert.equal(data.warnings.length, 1);
    assert.ok(parse('45-54-65 acheo 10').warnings.length > 0);
  });

  test(`${file}: four-number cross charges 12 times the stake in both regions`, () => {
    for (const region of ['central', 'north']) {
      for (const input of ['15-51-20-02 chéo 2', '15,51,20,02 CHEO 2', '15 51 20 02CHÉO2']) {
        const data = parse(input, region);
        assert.equal(data.warnings.length, 0);
        assert.equal(data.entries.length, 11);
        assert.deepEqual(plain(data.entries.slice(0, 6).map(entry => entry.number)),
          ['15 - 51', '51 - 20', '15 - 20', '15 - 02', '51 - 02', '20 - 02']);
        assert.equal(data.sums.da, 0);
        assert.equal(data.sums.cheo4, 24);
        assert.equal(data.sums.cheo || 0, 0);
        assert.equal(data.entries[6].value, 8);
        assert.equal(data.entries[6].value, 4 * 2);
        const result = calculate(data.sums, region);
        assert.deepEqual(plain(result.cheo4), region === 'central'
          ? { initial: 324_000, payable: 288_000, profit: 36_000 }
          : { initial: 552_000, payable: 480_000, profit: 72_000 });
        assert.deepEqual(plain(result.total), plain(result.cheo4));
      }
    }
  });

  test(`${file}: all four-number subsets pay 0/2/6/8 points without duplicate wins`, () => {
    for (const region of ['central', 'north']) {
      const data = parse('15-51-20-02 chéo 2', region);
      const numbers = ['15', '51', '20', '02'];
      const rate = region === 'central' ? 500_000 : 600_000;
      for (let mask = 0; mask < 16; mask++) {
        const selected = numbers.filter((_, index) => mask & (1 << index));
        const counts = detectWins(data.entries, [drawWith(region, selected.concat(selected))], region);
        const selection = new Map(counts.map((count, index) => [index, count]));
        const points = [0, 0, 2, 6, 8][selected.length];
        assert.equal(calculateWinnings(data.entries, selection, region), points * rate, selected.join('-'));
        const wins = [...resolveWins(data.entries, selection)];
        assert.equal(wins.length, points ? 1 : 0);
        if (points) assert.equal(data.entries[wins[0][0]].category, ['da', 'cheo', 'cheo4'][selected.length - 2]);
        assert.equal(counts[6], Number(selected.length === 4));
        if (selected.length === 4) assert.deepEqual(plain(counts), [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0]);
        const winners = [...resolveWins(data.entries, selection)].map(([index]) => data.entries[index].category);
        assert.deepEqual(plain(winners), selected.length < 2 ? [] : [selected.length === 4 ? 'cheo4' : selected.length === 3 ? 'cheo' : 'da']);
      }
      for (const selection of [[0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6], { 0: 1, 6: 1 }]) {
        assert.equal(calculateWinnings(data.entries, selection, region), 8 * rate);
        assert.deepEqual(plain([...resolveWins(data.entries, selection)]), [[6, 1]]);
      }
      const mixed = parse('15-51-20-02 chéo 2\n15-51-20 chéo 2\n15-51 đá 2', region);
      assert.equal(mixed.sums.cheo, 12);
      assert.equal(mixed.sums.cheo4, 24);
      assert.equal(mixed.sums.da, 4);
      assert.equal(calculateWinnings(mixed.entries, mixed.entries.map((_, index) => index), region), 16 * rate);
    }
  });

  test(`${file}: four-number UI supports partial/full wins, filtering and region switching`, () => {
    assert.ok(html.includes('<code>15-51-20-02 chéo 2</code>'));
    const ui = createUI(html);
    ui.calculate('15-51-20-02 chéo 2');
    assert.match(ui.nodes.get('cards').innerHTML, /24 điểm · 1 mục/);
    assert.match(ui.nodes.get('detail-body').innerHTML, /Trúng: 8 điểm/);
    ui.win(0, 1);
    assert.equal(ui.amount('win-total-val'), 1_000_000);
    ui.win(1, 1);
    ui.win(2, 1);
    assert.equal(ui.amount('win-da-val'), 0);
    assert.equal(ui.amount('win-cheo-val'), 3_000_000);
    assert.equal(ui.amount('win-cheo4-val'), 0);
    ui.win(6, 1);
    assert.deepEqual(ui.rows(), [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0]);
    assert.equal(ui.amount('win-da-val'), 0);
    assert.equal(ui.amount('win-cheo-val'), 0);
    assert.equal(ui.amount('win-cheo4-val'), 4_000_000);
    ui.filter('cheo');
    assert.equal(ui.rows().length, 4);
    ui.filter('cheo4');
    assert.equal(ui.rows().length, 1);
    ui.filter('da');
    assert.equal(ui.rows().length, 6);
    ui.filter('all');
    ui.switchRegion('north');
    ui.calculate('15-51-20-02 chéo 2');
    ui.click('btn-select-all');
    assert.deepEqual(ui.rows(), [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0]);
    assert.equal(ui.amount('win-cheo4-val'), 4_800_000);
    ui.switchRegion('central');
    assert.equal(ui.amount('win-cheo4-val'), 4_000_000);
  });

  test(`${file}: automatic four-number matching updates partial wins and preserves manual edits`, async () => {
    let numbers = ['15', '51', '20'];
    const ui = createUI(html, { fetch: async url => {
      const params = Object.fromEntries(new URL(url, 'http://test.local').searchParams);
      const draw = drawWith(params.region, numbers);
      return { ok: true, json: async () => ({ ...params, status: 'complete', draws: [draw], expectedStations: [draw.station], fetchedAt: new Date().toISOString() }) };
    } });
    ui.nodes.get('auto-enabled').checked = true;
    await settle();
    ui.calculate('15-51-20-02 chéo 2');
    assert.deepEqual(ui.rows(), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    assert.equal(ui.amount('win-da-val'), 0);
    assert.equal(ui.amount('win-cheo-val'), 3_000_000);
    assert.equal(ui.amount('win-cheo4-val'), 0);
    numbers.push('02');
    ui.click('draw-check');
    await settle();
    assert.deepEqual(ui.rows(), [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0]);
    assert.equal(ui.amount('win-da-val'), 0);
    assert.equal(ui.amount('win-cheo-val'), 0);
    assert.equal(ui.amount('win-cheo4-val'), 4_000_000);
    ui.win(0, 1);
    ui.calculate('15-51-20-02 chéo 2');
    assert.deepEqual(ui.rows(), [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert.equal(ui.amount('win-total-val'), 1_000_000);
    ui.click('draw-check');
    await settle();
    assert.deepEqual(ui.rows(), [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0]);
  });

  test(`${file}: UI displays charge points, filters cross rows and excludes double payouts`, () => {
    const ui = createUI(html);
    ui.calculate('45-54-65 chéo 10\n45-54 đá 10');
    assert.match(ui.nodes.get('cards').innerHTML, /aria-label="Bảng Chéo 3"/);
    assert.match(ui.nodes.get('cards').innerHTML, /aria-label="Bảng Chéo 4"/);
    assert.match(ui.nodes.get('cards').innerHTML, /60 điểm · 1 mục/);
    assert.match(ui.nodes.get('detail-body').innerHTML, /class="col-val">60<small/);
    assert.match(ui.nodes.get('detail-body').innerHTML, /Trúng: 30 điểm/);
    ui.win(0, 1);
    assert.equal(ui.amount('win-da-val'), 5_000_000);
    assert.equal(ui.amount('win-cheo-val'), 0);
    ui.win(3, 1);
    assert.deepEqual(ui.rows(), [0, 0, 0, 1, 0]);
    assert.equal(ui.amount('win-da-val'), 0);
    assert.equal(ui.amount('win-cheo-val'), 15_000_000);
    assert.equal(ui.amount('win-total-val'), 15_000_000);
    ui.win(4, 1);
    assert.equal(ui.amount('win-da-val'), 5_000_000);
    assert.equal(ui.amount('win-total-val'), 20_000_000);
    ui.filter('cheo');
    assert.equal(ui.rows().length, 1);
    ui.filter('da');
    assert.equal(ui.rows().length, 4);
    ui.filter('all');
    ui.win(3, 0);
    assert.deepEqual(ui.rows(), [0, 0, 0, 0, 1]);
    for (const index of [0, 1, 2]) ui.win(index, 1);
    assert.deepEqual(ui.rows(), [0, 0, 0, 1, 1]);
    assert.equal(ui.amount('win-total-val'), 20_000_000);
    ui.calculate('07 lo 1\n45-54-65 chéo 10\n45-54 đá 10');
    assert.deepEqual(ui.rows(), [0, 0, 0, 0, 1, 1]);
    ui.switchRegion('north');
    ui.calculate('45-54-65 chéo 10');
    ui.click('btn-select-all');
    assert.deepEqual(ui.rows(), [0, 0, 0, 1]);
    assert.equal(ui.amount('win-cheo-val'), 18_000_000);
    assert.equal(ui.amount('win-da-val'), 0);
    ui.switchRegion('central');
    assert.equal(ui.amount('win-total-val'), 20_000_000);
    ui.click('btn-clear-win');
    assert.equal(ui.amount('win-cheo-val'), 0);
    assert.equal(ui.amount('win-da-val'), 0);
    ui.switchRegion('north');
    assert.equal(ui.amount('win-total-val'), 18_000_000);
  });

  test(`${file}: automatic matching moves full wins to cross and preserves manual group edits`, async () => {
    let numbers = ['45', '54'];
    const ui = createUI(html, { fetch: async url => {
      const params = Object.fromEntries(new URL(url, 'http://test.local').searchParams);
      const draw = drawWith(params.region, numbers);
      return { ok: true, json: async () => ({ ...params, status: 'complete', draws: [draw], expectedStations: [draw.station], fetchedAt: new Date().toISOString() }) };
    } });
    ui.nodes.get('auto-enabled').checked = true;
    await settle();
    ui.calculate('45-54-65 chéo 10');
    assert.deepEqual(ui.rows(), [1, 0, 0, 0]);
    assert.equal(ui.amount('win-da-val'), 5_000_000);
    numbers = ['45', '54', '65'];
    ui.click('draw-check');
    await settle();
    assert.deepEqual(ui.rows(), [0, 0, 0, 1]);
    assert.equal(ui.amount('win-cheo-val'), 15_000_000);
    assert.equal(ui.amount('win-da-val'), 0);
    ui.win(0, 1);
    ui.calculate('45-54-65 chéo 10');
    assert.deepEqual(ui.rows(), [1, 0, 0, 0]);
    assert.equal(ui.amount('win-total-val'), 5_000_000);
    ui.click('draw-check');
    await settle();
    assert.deepEqual(ui.rows(), [0, 0, 0, 1]);
    ui.click('clear');
    assert.deepEqual(ui.rows(), []);
    assert.equal(ui.amount('win-total-val'), 0);
  });
}
