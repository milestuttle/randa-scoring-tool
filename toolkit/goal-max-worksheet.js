// Live math for the Goal and Max worksheet. Points use the same formula and
// rounding as calculateMSL() in ../calculator-msl-simple.js.
const round2 = x => Math.round(x * 100) / 100;

function earned(score, goal, max, weight) {
  const min = 2 * goal - max;
  const share = Math.min(1, Math.max(0, (score - min) / (max - min)));
  return { share, points: round2(round2(share * 300) * (weight / 30)) };
}

if (typeof document !== 'undefined') {
  const $ = id => document.getElementById(id);
  const num = id => {
    const text = $(id).value.replace('%', '').trim();
    return text === '' ? NaN : Number(text);
  };
  const show = (n, digits = 2) => String(Number(n.toFixed(digits)));

  const update = () => {
    const [base, goal, max, weight] = ['base', 'goal', 'max', 'weight'].map(num);
    const hasRange = max > goal;
    const hasWeight = weight > 0 && weight <= 29;
    const min = round2(2 * goal - max);
    $('pool').textContent = hasWeight ? show(weight * 10) : '';
    $('min').textContent = hasRange ? show(min) : '';

    const scores = [base, goal, (goal + max) / 2, max];
    document.querySelectorAll('#earn tbody tr').forEach((row, i) => {
      const cells = row.querySelectorAll('.n');
      const ok = hasRange && !isNaN(scores[i]);
      const result = ok ? earned(scores[i], goal, max, hasWeight ? weight : 0) : null;
      cells[0].textContent = ok ? show(scores[i]) : '';
      if (i === 0) cells[1].textContent = ok ? show(result.share * 100, 1) + '%' : '';
      cells[2].textContent = ok && hasWeight ? show(result.points) : '';
    });

    const notes = [];
    if (max <= goal) notes.push('Max must be higher than Goal.');
    if (weight > 29) notes.push('One individual measure can be at most 29%, because IPR needs at least 1%.');
    if (weight <= 0) notes.push('Weight must be more than 0%.');
    if (hasRange) {
      if (min < 0) notes.push(`Min is below zero (${show(min)}), so even a score of 0 would earn points. Bring Max closer to Goal.`);
      if (base >= goal) notes.push('Your Goal is at or below your baseline, so no improvement would earn half the points or more.');
      else if (base > min) notes.push(`Repeating your baseline would earn ${show(earned(base, goal, max, 0).share * 100, 1)}% of the points. Be ready to explain why that's fair, or adjust.`);
      if (goal > 0 && max - goal < goal * 0.01) notes.push('Max is very close to Goal, so a tiny change in score moves you from half to full points.');
    }
    $('msg').innerHTML = notes.map(n => `<p>${n}</p>`).join('');
  };

  document.addEventListener('input', update);
  $('print').addEventListener('click', () => window.print());
  $('clear').addEventListener('click', () => {
    document.querySelectorAll('input, textarea').forEach(el => { el.value = ''; });
    update();
  });
  update();
}

if (typeof module !== 'undefined') module.exports = { earned };
