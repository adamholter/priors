/** Working embeds a creator can start from. Each reads the page's own leaderboard through the bridge, so it shows real results at once. */
export const EMBED_STARTERS: { id: string; label: string; title: string; html: string }[] = [
  {
    id: "bars",
    label: "Start from a bar chart",
    title: "Top models",
    html: `<style>
  .row { display: grid; grid-template-columns: minmax(90px, 180px) 1fr 64px; gap: 12px; align-items: center; padding: 5px 0; }
  .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .track { height: 12px; border-radius: 3px; background: var(--priors-border-soft); }
  .bar { height: 100%; border-radius: 3px; background: var(--priors-accent); }
  .value { text-align: right; font-family: var(--priors-font-mono); color: var(--priors-text-2); }
</style>
<div id="chart"></div>
<script>
  priors.rows().then((rows) => {
    const top = rows.filter((r) => r.value != null).slice(0, 10);
    const max = Math.max(...top.map((r) => Math.abs(r.value)), 1e-9);
    const chart = document.getElementById("chart");
    for (const r of top) {
      const row = document.createElement("div");
      row.className = "row";
      row.innerHTML = '<span class="name"></span><span class="track"><span class="bar" style="display:block"></span></span><span class="value"></span>';
      row.querySelector(".name").textContent = r.model;
      row.querySelector(".bar").style.width = (100 * Math.abs(r.value)) / max + "%";
      if (r.color) row.querySelector(".bar").style.background = r.color;
      row.querySelector(".value").textContent = Math.round(r.value * 10) / 10;
      chart.append(row);
    }
  });
</script>
`,
  },
  {
    id: "search",
    label: "Start from a search box",
    title: "Find a model",
    html: `<style>
  input { width: 100%; padding: 10px 12px; font: inherit; color: inherit; background: var(--priors-surface); border: 1px solid var(--priors-border); border-radius: 6px; }
  ul { list-style: none; margin: 10px 0 0; padding: 0; }
  li { display: flex; justify-content: space-between; gap: 12px; padding: 8px 2px; border-bottom: 1px solid var(--priors-border-soft); }
  a { color: inherit; cursor: pointer; }
</style>
<input id="q" placeholder="Search models" aria-label="Search models">
<ul id="list"></ul>
<script>
  priors.rows().then((rows) => {
    const list = document.getElementById("list"), q = document.getElementById("q");
    const draw = () => {
      const words = q.value.toLowerCase();
      list.replaceChildren(...rows.filter((r) => r.model.toLowerCase().includes(words)).slice(0, 8).map((r) => {
        const li = document.createElement("li"), a = document.createElement("a"), v = document.createElement("span");
        a.textContent = r.rank + ". " + r.model;
        a.onclick = () => priors.open(r.url);
        v.textContent = r.value ?? "";
        li.append(a, v);
        return li;
      }));
    };
    q.oninput = draw;
    draw();
  });
</script>
`,
  },
];
