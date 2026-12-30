(async () => {
  const w = ms => new Promise(r => setTimeout(r, ms)), out = {}, id = [...items.keys()][0];
  out.markdown = markdown().s.trim().slice(0, 90);
  items.set("x", { id: "x", at: new Date(0).toISOString(), text: "<img src=x onerror=window.HACKED=1> old", secs: 1, app: "a" }); draw(); await w(150);
  out.html_is_inert = !window.HACKED && !document.querySelector("#list img");
  $("range").value = "1"; out.today_filter = inRange().length; $("range").value = "0"; $("q").value = "OLD"; out.search = inRange().length; $("q").value = ""; items.delete("x"); draw();
  $("write").value = "Freya"; $("say").value = "freeya"; $("addword").requestSubmit(); await w(200); out.dictionary_rows = document.querySelectorAll(".word").length;
  const del = [...document.querySelectorAll(".acts button")].at(-1); del.click(); await w(50); out.first_click_keeps = items.has(id); del.click(); await w(400); out.second_click_deletes = !items.has(id);
  return JSON.stringify(out);
})()
