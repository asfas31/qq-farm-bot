/** 开业大吉插件前端（餐厅活动页，宿主 PluginPanelHost 挂载）。 */
function readStorage(key) { try { const raw = window.localStorage.getItem(key); if (!raw) return ''; try { return JSON.parse(raw); } catch { return raw; } } catch { return ''; } }
function esc(v) { return String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function mount(el) {
  let disposed = false, state = null, busy = false, notice = '';
  const accountId = () => String(readStorage('current_account_id') || '');
  const token = () => String(readStorage('admin_token') || '');
  async function callApi(path, options) {
    const headers = { 'Content-Type': 'application/json' };
    if (accountId()) headers['x-account-id'] = accountId();
    if (token()) headers['x-admin-token'] = token();
    const res = await fetch(path, { ...(options || {}), headers });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body || body.ok === false) throw new Error((body && (body.error || body.message)) || `请求失败 ${res.status}`);
    return body.data;
  }
  function rows() {
    if (!state) return '<p>加载中…</p>';
    if (!state.available) return '<p>活动未开启或账号未创建餐厅</p>';
    return `<p>积分 ${state.score} · 可领任务 ${state.claimableTasks} · 可领里程碑 ${state.claimableMilestones}</p>
      <ul>${(state.tasks||[]).map(t=>`<li>${esc(t.desc)} <span>${t.progress}/${t.target}${t.status===3?' · 已领取':t.status===2?' · 可领取':''} · ${esc(t.reward)}</span></li>`).join('')}</ul>
      <p>套装里程碑：${(state.milestones||[]).map(m=>`${m.threshold}分${m.status===3?'已领':m.status===2?'可领':''}`).join(' / ')}</p>`;
  }
  function render() {
    if (disposed) return;
    el.innerHTML = `<div class="rp-act"><div class="rp-head"><strong>开业大吉</strong>
      <span><button data-act="refresh" ${busy?'disabled':''}>刷新</button>
      <button data-act="tick" ${busy?'disabled':''}>立即领取免费奖励</button></span></div>
      ${notice?`<p class="rp-notice">${esc(notice)}</p>`:''}${rows()}</div>`;
    el.querySelectorAll('button').forEach(b => b.addEventListener('click', () => void onClick(b.dataset.act)));
  }
  async function refresh() { try { state = await callApi('/api/activity/kaiye-daji'); } catch (e) { notice = e.message || '加载失败'; } render(); }
  async function onClick(act) {
    if (busy) return; busy = true; render();
    try {
      if (act === 'tick') { const r = await callApi('/api/activity/kaiye-daji/tick', { method: 'POST', body: '{}' }); notice = (r.actions || []).join('；') || '没有可领取的免费奖励'; state = r.state || state; }
      else await refresh();
    } catch (e) { notice = e.message || '操作失败'; } finally { busy = false; render(); }
  }
  render(); void refresh();
  return () => { disposed = true; el.innerHTML = ''; };
}
export default { mount };
