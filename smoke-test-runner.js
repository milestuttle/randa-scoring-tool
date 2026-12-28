// Command-line tests for the MSL Simple calculator.
// Loads the real calculator-msl-simple.js with a minimal stand-in for the page,
// so these tests fail if the shipped code changes. Run: node smoke-test-runner.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

console.log('🧪 Running CLI Smoke Tests for MSL Simple Engine...\n');

let passed = 0;
let failed = 0;

function assert(name, condition, details = '') {
  if (condition) {
    console.log(`  ✓ PASS: ${name}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${name} — ${details}`);
    failed++;
  }
}

const source = fs.readFileSync(path.join(__dirname, 'calculator-msl-simple.js'), 'utf8');

/**
 * Loads a fresh copy of the calculator. `now` sets the date the code sees.
 */
function loadCalculator(now = new Date(2026, 9, 15)) {
  const elements = {};
  const rows = [];
  const storage = {};

  class FixedDate extends Date {
    constructor(...args) {
      if (args.length) super(...args);
      else super(now.getTime());
    }
  }

  const context = vm.createContext({
    console,
    setTimeout,
    clearTimeout,
    Date: FixedDate,
    localStorage: {
      getItem: key => (key in storage ? storage[key] : null),
      setItem: (key, value) => { storage[key] = value; },
      removeItem: key => { delete storage[key]; }
    },
    document: {
      readyState: 'loading', // keeps init() from running against the stand-in page
      addEventListener() {},
      getElementById: id => elements[id] || null,
      querySelectorAll: () => rows
    }
  });
  vm.runInContext(source, context);

  // Each measure: { w, g, x, a }. The first is IPR, which has a fixed scale.
  context.setMeasures = measures => {
    rows.length = 0;
    measures.forEach((m, i) => {
      const index = String(i + 1);
      const isIPR = i === 0;
      rows.push({ dataset: { index }, classList: { contains: cls => isIPR && cls === 'ipr-row' } });
      const field = (name, value) => {
        elements[`msl-${name}-${index}`] = { value: value === undefined ? '' : String(value) };
      };
      field('name', isIPR ? 'IPR' : `Measure ${index}`);
      field('desc', '');
      field('weight', m.w);
      if (!isIPR) {
        field('goal', m.g);
        field('max', m.x);
      }
      field('actual', m.a);
    });
    return context.calculateMSL();
  };
  context.storage = storage;
  return context;
}

const calc = loadCalculator();
const ipr = (a, w = 10) => ({ w, a });
const measure = (a, w = 20, g = 85, x = 100) => ({ w, g, x, a });

// 1. Escaping
console.log('Escaping');
assert('escapeHTML handles scripts', calc.escapeHTML('<script>alert(1)</script>') === '&lt;script&gt;alert(1)&lt;/script&gt;');
assert('escapeHTML handles quotes and ampersands', calc.escapeHTML('A & B "C"') === 'A &amp; B &quot;C&quot;');
assert('escapeHTML handles null/undefined', calc.escapeHTML(null) === '' && calc.escapeHTML(undefined) === '');

// 2. Rating and RANDA entry
console.log('\nRating and RANDA entry');
[
  [0, '0.00', 'Less Than Expected'],
  [99, '0.99', 'Less Than Expected'],
  [99.49, '0.99', 'Less Than Expected'],
  [99.5, '1.00', 'Expected'],
  [100, '1.00', 'Expected'],
  [150, '1.50', 'Expected'],
  [200, '2.00', 'Expected'],
  [200.4, '2.00', 'Expected'],
  [200.5, '2.01', 'More Than Expected'],
  [231.5, '2.32', 'More Than Expected'],
  [231.67, '2.32', 'More Than Expected'],
  [300, '3.00', 'More Than Expected']
].forEach(([score, entry, rating]) => {
  const gotEntry = calc.formatRandaEntry(score);
  const gotRating = calc.getMSLRating(score);
  assert(`${score} -> entry ${entry}, ${rating}`, gotEntry === entry && gotRating === rating, `Got: ${gotEntry}, ${gotRating}`);
});

// 3. School year
console.log('\nSchool year');
[
  [new Date(2026, 7, 15), '2026-2027'],
  [new Date(2026, 6, 1), '2026-2027'],
  [new Date(2026, 5, 30), '2025-2026'],
  [new Date(2027, 0, 15), '2026-2027']
].forEach(([date, expected]) => {
  const got = loadCalculator(date).getCurrentSchoolYear();
  assert(`${date.toDateString()} -> ${expected}`, got === expected, `Got: ${got}`);
});

const saver = loadCalculator();
saver.setMeasures([ipr(50), measure(85)]);
saver.saveState();
const savedState = JSON.parse(saver.storage[vm.runInContext('STORAGE_KEY', saver)]);
assert('Saved data records the school year', savedState.schoolYear === '2026-2027', `Got: ${savedState.schoolYear}`);

// 4. Scoring through the real calculateMSL
console.log('\nScoring');
const flagship = calc.setMeasures([ipr(85), measure(92)]);
assert('Explainer example: 85.00 + 146.67 = 231.67', flagship.score === 231.67 && flagship.measures[1].weighted === 146.67, `Got: ${flagship.score}`);
assert('Explainer example: 73.33% of range', flagship.measures[1].percentage === 73.33, `Got: ${flagship.measures[1].percentage}`);
assert('Min = 2 x Goal - Max', flagship.measures[1].minScore === 70, `Got: ${flagship.measures[1].minScore}`);

const atGoal = calc.setMeasures([ipr(50), measure(85)]);
assert('Every measure at Goal = 150', atGoal.score === 150 && atGoal.rating === 'Expected', `Got: ${atGoal.score}, ${atGoal.rating}`);

const atMax = calc.setMeasures([ipr(100), measure(100)]);
assert('Every measure at Max = 300', atMax.score === 300 && atMax.rating === 'More Than Expected', `Got: ${atMax.score}, ${atMax.rating}`);

const atMin = calc.setMeasures([ipr(0), measure(70)]);
assert('Every measure at Min = 0', atMin.score === 0 && atMin.rating === 'Less Than Expected', `Got: ${atMin.score}, ${atMin.rating}`);

const threeMeasures = calc.setMeasures([ipr(50), measure(70, 10), measure(100, 10)]);
assert('Three measures add up', threeMeasures.valid && threeMeasures.score === 150, `Got: ${threeMeasures.score}`);

// 5. Scores outside the range are legitimate and count at the limit
console.log('\nScores outside the range');
const aboveMax = calc.setMeasures([ipr(85), measure(120)]);
assert('Above Max earns full points and no more', aboveMax.valid && aboveMax.measures[1].weighted === 200, `Got: ${aboveMax.measures[1].weighted}`);
const belowMin = calc.setMeasures([ipr(85), measure(50)]);
assert('Below Min earns zero', belowMin.valid && belowMin.measures[1].weighted === 0, `Got: ${belowMin.measures[1].weighted}`);

// 6. Notes on unusual Goal and Max settings
console.log('\nGoal and Max notes');
const noteFor = (goal, max) => calc.setMeasures([ipr(50), measure(undefined, 20, goal, max)]).measures[1].setupNote;
assert('Goal 30, Max 100 notes a Min below zero', noteFor(30, 100).includes('Calculated Min (-40)') && noteFor(30, 100).includes('28.6%'), `Got: ${noteFor(30, 100)}`);
assert('Goal 85, Max 85.1 notes a narrow range', noteFor(85, 85.1).includes('within 1% of Goal'), `Got: ${noteFor(85, 85.1)}`);
assert('Goal 85, Max 100 has no note', noteFor(85, 100) === '', `Got: ${noteFor(85, 100)}`);
assert('Goal 50, Max 100 (Min exactly 0) has no note', noteFor(50, 100) === '', `Got: ${noteFor(50, 100)}`);
assert('Goal 750, Max 770 has no note', noteFor(750, 770) === '', `Got: ${noteFor(750, 770)}`);
assert('Goal 100, Max 101 (exactly 1%) has no note', noteFor(100, 101) === '', `Got: ${noteFor(100, 101)}`);
assert('Goal 0 has no note', noteFor(0, 10) === '', `Got: ${noteFor(0, 10)}`);
assert('Notes do not block a valid result', calc.setMeasures([ipr(50), measure(0, 20, 30, 100)]).valid);
assert('IPR never gets a note', calc.setMeasures([ipr(50), measure(85)]).measures[0].setupNote === '');

// 7. Weights and display
console.log('\nWeights and display');
assert('Weights with decimals can total exactly 30', calc.setMeasures([ipr(50, 10.1), measure(85, 9.9), measure(85, 10)]).weightsValid);
assert('Total of 30.008% is not valid', !calc.setMeasures([ipr(100), measure(100, 10.004), measure(100, 10.004)]).valid);
assert('Total of 29.992% is not valid', !calc.setMeasures([ipr(100), measure(100, 9.996), measure(100, 9.996)]).valid);
assert('A total just off 30 shows its real value', calc.formatWeight(30.008) === '30.008', `Got: ${calc.formatWeight(30.008)}`);
assert('Ordinary weights keep one decimal', calc.formatWeight(10) === '10.0' && calc.formatWeight(10.3) === '10.3');
// These weights total exactly 30, but rounding each measure's points adds up to 300.01
const maxedSplit = calc.setMeasures([ipr(100), measure(100, 10.0025), measure(100, 9.9975)]);
const rawPoints = maxedSplit.measures.reduce((sum, m) => sum + m.weighted, 0);
assert('Score never exceeds 300', maxedSplit.valid && rawPoints > 300 && maxedSplit.score === 300, `Got: ${maxedSplit.score} from ${rawPoints}`);
const decimalMin = calc.setMeasures([ipr(50), measure(1.2, 20, 1.1, 1.3)]);
assert('Min has no floating-point noise', decimalMin.measures[1].minScore === 0.9, `Got: ${decimalMin.measures[1].minScore}`);
assert('Name of only spaces counts as blank', (() => {
  const c = loadCalculator();
  c.setMeasures([ipr(50), measure(85)]);
  c.document.getElementById('msl-name-2').value = '   ';
  return c.calculateMSL().measures[1].name === '';
})());

// 8. Saved data checks
console.log('\nSaved data checks');
const savedRow = index => ({ index, name: '', desc: '', weight: '10', goal: '', max: '', actual: '' });
assert('Normal saved data is accepted', calc.isValidSavedState({ measures: [savedRow('1'), savedRow('3')] }));
assert('Numeric indexes are accepted', calc.isValidSavedState({ measures: [savedRow(1), savedRow(2)] }));
assert('Empty data is rejected', !calc.isValidSavedState(null) && !calc.isValidSavedState({}) && !calc.isValidSavedState({ measures: [] }));
assert('A missing row is rejected', !calc.isValidSavedState({ measures: [savedRow('1'), null] }));
assert('A first row that is not IPR is rejected', !calc.isValidSavedState({ measures: [savedRow('2')] }));
assert('Repeated rows are rejected', !calc.isValidSavedState({ measures: [savedRow('1'), savedRow('1')] }));
assert('Markup in an index is rejected', !calc.isValidSavedState({ measures: [savedRow('1"><img src=x>')] }));

// 9. Structure rules
console.log('\nStructure rules');
assert('IPR alone is not valid', !calc.setMeasures([ipr(50, 30)]).valid);
assert('IPR above 10% is not valid', !calc.setMeasures([ipr(50, 11), measure(85, 19)]).valid);
assert('IPR below 1% is not valid', !calc.setMeasures([ipr(50, 0.5), measure(85, 29.5)]).valid);
assert('IPR at 1% is valid', calc.setMeasures([ipr(50, 1), measure(85, 29)]).valid);
assert('Four measures are not valid', !calc.setMeasures([ipr(50), measure(85, 10), measure(85, 5), measure(85, 5)]).valid);
assert('Weights under 30% are not valid', !calc.setMeasures([ipr(50), measure(85, 15)]).valid);
assert('Weights over 30% are not valid', !calc.setMeasures([ipr(50), measure(85, 25)]).valid);
assert('Max at or below Goal is not valid', !calc.setMeasures([ipr(50), measure(85, 20, 85, 85)]).valid);
assert('Missing score is not valid', !calc.setMeasures([ipr(50), measure(undefined)]).valid);

// Toolkit worksheet must score a measure exactly as the calculator does
console.log('\nToolkit worksheet');
{
  const { earned } = require('./toolkit/goal-max-worksheet.js');
  const mismatches = [];
  for (const w of [20, 25, 29]) {
    for (const [g, x] of [[85, 100], [68, 80], [3, 3.6], [40, 100]]) {
      for (let a = 0; a <= 110; a += x < 10 ? 0.1 : 3.7) {
        const expected = calc.setMeasures([ipr(50, 30 - w), measure(a, w, g, x)]).measures[1].weighted;
        if (earned(a, g, x, w).points !== expected) mismatches.push([w, g, x, a]);
      }
    }
  }
  assert('worksheet points match the calculator', mismatches.length === 0, JSON.stringify(mismatches.slice(0, 5)));
}

// 10. Score card guidance
console.log('\nScore card guidance');
const guide = measures => calc.getGuideMessage(calc.setMeasures(measures));
assert('Short weight asks for 30%', guide([ipr(undefined), measure(undefined, 10)]).startsWith('Set total MSL weight to 30.0%'));
assert('Missing Goal asks for Goal and Max', guide([ipr(undefined), measure(undefined, 20, '', 100)]) === 'Enter Goal Score and Max Score for all measures');
assert('Finished plan with no scores says it is ready to print', guide([ipr(undefined), measure(undefined)]).startsWith('Your Goal Plan is ready to print'));
assert('Some scores entered counts them', guide([ipr(50), measure(undefined)]) === 'Enter score achieved for all measures (1/2 entered)');

console.log(`\n========================================`);
console.log(`Total: ${passed + failed} | Passed: ${passed} | Failed: ${failed}`);
console.log(`========================================\n`);

if (failed > 0) process.exit(1);
