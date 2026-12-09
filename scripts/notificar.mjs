/* =====================================================================
   Família Ordonhas — envio das notificações (roda no GitHub Actions)

   node scripts/notificar.mjs manha   → 8h: o que cada um tem pro dia
   node scripts/notificar.mjs noite   → 20h: lembrete do que ficou pendente
   node scripts/notificar.mjs novas   → a cada 5 min: o que foi marcado na agenda (avisa só quem vai fazer)
                                        + lembrete uns 30 min antes do horário marcado

   Lê e grava no Firestore pela API pública, usando os Secrets do repositório.
   ===================================================================== */
import webpush from 'web-push';

/* Limpa o que vier colado nos Secrets: espaços, quebras de linha, aspas,
   e um "NOME=" ou "Secret:" que tenha vindo junto sem querer. */
const limpa = (v, chave) => {
  let x = String(v || '').replace(/[\s"'`]/g, '');
  if (chave) x = x.replace(/=+$/, '').replace(/^.*[:=]/, '').replace(/\+/g, '-').replace(/\//g, '_');
  else x = x.replace(/^(Secret|Segredo):/i, '').replace(/^[A-Z_]+=/, '');
  return x;
};
const env = process.env;
const KEY = limpa(env.FIREBASE_API_KEY), PROJ = limpa(env.FIREBASE_PROJECT_ID), CASA = limpa(env.CASA_CODIGO);
/* a chave pública não é segredo: se a colada vier estragada, usa a mesma do app */
const PUB_APP = 'BGQmDs2r1RqHIrdkEcv5b4hZibENfxGOYRCrCJ4v6RgbyarJlOBzwwdVG8jdP9qkNSl7jugAP-KVMUFlMckCbMg';
let VAPID_PUBLIC = limpa(env.VAPID_PUBLIC, true);
if (VAPID_PUBLIC.length !== 87) { console.log(`VAPID_PUBLIC com ${VAPID_PUBLIC.length} caracteres (esperado 87) — usando a chave pública do app.`); VAPID_PUBLIC = PUB_APP; }
const VAPID_PRIVATE = limpa(env.VAPID_PRIVATE, true);
if (VAPID_PRIVATE && VAPID_PRIVATE.length !== 43) console.log(`Atenção: VAPID_PRIVATE com ${VAPID_PRIVATE.length} caracteres (esperado 43). Cole de novo no GitHub.`);
let VAPID_SUBJECT = limpa(env.VAPID_SUBJECT).replace(/^.*?(mailto:)/i, 'mailto:');
if (!/^(mailto:|https:)/.test(VAPID_SUBJECT)) VAPID_SUBJECT = 'mailto:phelipiordonhas@gmail.com';
const modo = process.argv[2] || 'novas';

for (const [n, v] of Object.entries({FIREBASE_API_KEY: KEY, FIREBASE_PROJECT_ID: PROJ, CASA_CODIGO: CASA, VAPID_PUBLIC, VAPID_PRIVATE})) {
  if (!v) { console.error(`Falta o Secret ${n} no GitHub.`); process.exit(1); }
}
webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);

/* ---------- mesmas pessoas e regras do app (manter igual ao index.html) ---------- */
const MEMBERS = [
  {id: 'tatiane', name: 'Tatiane'},
  {id: 'bruno',   name: 'Bruno'},
  {id: 'melissa', name: 'Melissa'},
  {id: 'phelipi', name: 'Phelipi'},
];
const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const memberById = id => MEMBERS.find(m => m.id === id) || null;
const pad = n => String(n).padStart(2, '0');
const todayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayNum = (d = new Date()) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
function occIndex(t, d = new Date()) {
  const dn = dayNum(d);
  if (t.freq === 'semana') {
    const days = [...(t.days || [])].sort((a, b) => a - b);
    return Math.floor((dn + 4) / 7) * Math.max(1, days.length) + Math.max(0, days.indexOf(d.getDay()));
  }
  if (t.freq === 'unica') return 0;
  return dn;
}
const poolOf = t => { const p = (t.pool && t.pool.length) ? t.pool : MEMBERS.map(m => m.id); return MEMBERS.filter(m => p.includes(m.id)); };
function whoFor(t, d = new Date()) {
  if (t.resp === 'rodizio') {
    const ms = poolOf(t), n = ms.length;
    if (!n) return null;
    return ms[(((occIndex(t, d) + (t.offset || 0)) % n) + n) % n];
  }
  return memberById(t.resp);
}
const semanaDe = (d = new Date()) => Math.floor((dayNum(d) + 4) / 7);
const doneId = t => t.freq === 'unica' ? `${t.id}_unica` : t.freq === 'flex' ? `${t.id}_s${semanaDe()}` : `${t.id}_${todayKey()}`;
function isDueToday(t, doneIds) {
  // "mudar dia": só aquela vez a tarefa fixa foi pra outro dia
  if (t.mov && t.freq !== 'unica') {
    const k = todayKey();
    if (t.mov[k] && t.mov[k] !== k) return false;
    if (Object.keys(t.mov).some(o => o !== k && t.mov[o] === k)) return true;
  }
  if (t.freq === 'unica') return !doneIds.has(doneId(t)) && (t.date || todayKey()) <= todayKey();
  if (t.freq === 'flex') return (t.days || []).includes(new Date().getDay()) && (!doneIds.has(doneId(t)) || doneHoje.has(doneId(t)));
  if (t.freq === 'diaria') return true;
  if (t.freq === 'semana') return (t.days || []).includes(new Date().getDay());
  if (t.freq === 'ciclo') { const c = t.ciclo || 1; return ((dayNum() - (t.inicio || 0)) % c + c) % c === 0; }
  return false;
}
function dataCurta(key) {
  if (!key || key <= todayKey()) return 'hoje';
  const [y, m, d] = key.split('-').map(Number), dt = new Date(y, m - 1, d);
  return DAYS[dt.getDay()].toLowerCase() + ', dia ' + d;
}
// separa com " · ": nomes como "Limpar a cozinha e a lavanderia" já têm "e" no meio
const lista = a => a.join(' · ');

/* ---------- rede: tenta de novo se a conexão falhar (no GitHub às vezes dá tempo esgotado) ---------- */
import dns from 'node:dns';
try { dns.setDefaultResultOrder('ipv4first'); } catch {}
const fetchBase = globalThis.fetch;
globalThis.fetch = async (url, opt) => {
  for (let i = 1; ; i++) {
    try {
      const r = await fetchBase(url, {...opt, signal: AbortSignal.timeout(20000)});
      if (r.status >= 500 && i < 4) throw new Error('servidor ' + r.status);
      return r;
    } catch (e) {
      if (i >= 4) throw e;
      console.log(`conexão falhou (${e.cause?.code || e.message}), tentando de novo (${i}/3)…`);
      await new Promise(ok => setTimeout(ok, 3000 * i));
    }
  }
};

/* ---------- Firestore (API REST) ---------- */
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJ}/databases/(default)/documents/casas/${encodeURIComponent(CASA)}`;
function val(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(val);
  if ('mapValue' in v) return obj(v.mapValue.fields || {});
  if ('timestampValue' in v) return v.timestampValue;
  return null;
}
const obj = f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, val(v)]));
async function listar(col) {
  const out = []; let tok = '';
  do {
    const r = await fetch(`${BASE}/${col}?key=${KEY}&pageSize=300${tok ? `&pageToken=${tok}` : ''}`);
    if (!r.ok) throw new Error(`Erro lendo ${col}: ${r.status} ${await r.text()}`);
    const j = await r.json();
    for (const d of j.documents || []) out.push({id: d.name.split('/').pop(), ...obj(d.fields || {})});
    tok = j.nextPageToken || '';
  } while (tok);
  return out;
}
const marcar = (id, campo) => fetch(`${BASE}/tasks/${id}?key=${KEY}&updateMask.fieldPaths=${campo}`, {
  method: 'PATCH', headers: {'content-type': 'application/json'},
  body: JSON.stringify({fields: {[campo]: {booleanValue: true}}}),
});
const apagar = (col, id) => fetch(`${BASE}/${col}/${id}?key=${KEY}`, {method: 'DELETE'});

/* ---------- envio ---------- */
let inscricoes = [];
let doneHoje = new Set();
async function enviar(memberId, payload) {
  const subs = inscricoes.filter(s => s.member === memberId);
  for (const s of subs) {
    try {
      await webpush.sendNotification(JSON.parse(s.sub), JSON.stringify(payload), {TTL: 6 * 3600, urgency: 'high'});
      console.log(`→ ${memberId}: ${payload.title} — ${payload.body}`);
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) { await apagar('inscricoes', s.id); inscricoes = inscricoes.filter(x => x !== s); console.log(`inscrição antiga removida (${memberId})`); }
      else console.error(`falha enviando pra ${memberId}:`, e.statusCode || '', e.body || e.message);
    }
  }
  if (!subs.length) console.log(`(${memberId} ainda não ativou as notificações)`);
}

// perto do horário: de ~40 min antes até 30 min depois (o GitHub às vezes atrasa a rodada de 5 em 5 min)
const minAgora = () => { const a = new Date(); return a.getHours() * 60 + a.getMinutes(); };
function perto(t) { const [h, mi] = String(t.hora).split(':').map(Number), alvo = h * 60 + mi; return minAgora() >= alvo - 40 && minAgora() <= alvo + 30; }

async function main() {
  const [tasks, done, perfis] = await Promise.all([listar('tasks'), listar('done'), listar('perfis').catch(() => [])]);
  inscricoes = await listar('inscricoes');
  const doneIds = new Set(done.map(d => d.id));
  doneHoje = new Set(done.filter(d => d.date === todayKey()).map(d => d.id));

  if (modo === 'manha' || modo === 'noite') {
    for (const m of MEMBERS) {
      const minhas = tasks.filter(t => isDueToday(t, doneIds) && whoFor(t)?.id === m.id);
      const pend = minhas.filter(t => !doneIds.has(doneId(t)));
      const alvo = modo === 'manha' ? minhas : pend;
      if (!alvo.length) continue;
      const nomes = alvo.map(t => t.name);
      const payload = modo === 'manha'
        ? {title: `Bom dia, ${m.name}`, body: `Hoje: ${lista(nomes)}`, tag: 'manha'}
        : {title: alvo.length > 1 ? `Faltam ${alvo.length} tarefas` : 'Falta 1 tarefa', body: lista(nomes), tag: 'noite'};
      await enviar(m.id, payload);
    }
  }

  // de manhã: o que ficou sem marcar ontem (pra marcar se fez, ou pra lembrar)
  if (modo === 'manha') {
    const ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
    const kOntem = todayKey(ontem), inicioHoje = new Date(new Date().toDateString()).getTime();
    const devidaOntem = t => {
      if (t.freq === 'unica' || t.freq === 'flex') return false;
      if (t.created && t.created >= inicioHoje) return false;   // criada hoje, não conta pra ontem
      if (t.mov) { if (t.mov[kOntem] && t.mov[kOntem] !== kOntem) return false; if (Object.keys(t.mov).some(o => o !== kOntem && t.mov[o] === kOntem)) return true; }
      if (t.freq === 'diaria') return true;
      if (t.freq === 'semana') return (t.days || []).includes(ontem.getDay());
      if (t.freq === 'ciclo') { const c = t.ciclo || 1; return ((dayNum(ontem) - (t.inicio || 0)) % c + c) % c === 0; }
      return false;
    };
    for (const m of MEMBERS) {
      const falt = tasks.filter(t => devidaOntem(t) && whoFor(t, ontem)?.id === m.id && !doneIds.has(`${t.id}_${kOntem}`));
      if (!falt.length) continue;
      await enviar(m.id, {title: falt.length > 1 ? `${falt.length} tarefas de ontem ficaram sem marcar` : 'Uma tarefa de ontem ficou sem marcar',
        body: `${lista(falt.map(t => t.name))}. Se você fez, marque no app.`, tag: 'ontem'});
    }
  }

  if (modo === 'novas') {
    const desde = Date.now() - 24 * 3600 * 1000;
    // 1) algo novo marcado na agenda: avisa quem vai fazer
    const novas = tasks.filter(t => !t.notificado && t.by && (t.created || 0) > desde && (t.freq === 'unica' || (t.resp && t.by !== t.resp)));
    for (const t of novas) {
      const de = memberById(t.by)?.name || 'Alguém';
      const quem = memberById(t.resp);
      const quando = t.freq === 'unica' ? ` · ${dataCurta(t.date)}${t.hora ? ' às ' + t.hora : ''}` : '';
      // agenda: todo mundo recebe igual, inclusive quem marcou ("Tatiane marcou uma obrigação para Tatiane")
      // só quem vai fazer é avisado (se for "qualquer um", avisa todos)
      if (t.freq === 'unica') {
        const para = quem ? [quem] : MEMBERS;
        for (const m of para) await enviar(m.id, {title: quem && t.by === quem.id ? 'Você marcou uma obrigação' : `${de} marcou uma obrigação pra você`, body: `${t.name}${quando}`, tag: 'nova-' + t.id});
      } else if (quem && quem.id !== t.by) {
        await enviar(quem.id, {title: `${de} marcou uma obrigação pra você`, body: t.name, tag: 'nova-' + t.id});
      }
      await marcar(t.id, 'notificado');
      if (t.freq === 'unica' && t.hora && t.date === todayKey() && perto(t)) { t.lembrado = true; await marcar(t.id, 'lembrado'); }   // já avisou com o horário: sem segundo aviso
    }
    if (!novas.length) console.log('nenhuma tarefa nova');

    // "Vou ao mercado": avisa o resto da família pra completar a lista
    for (const p of perfis) {
      if (!p.mercado || Date.now() - p.mercado > 20 * 60e3 || p.mercadoAvisado === p.mercado) continue;
      const quem = memberById(p.id)?.name || 'Alguém';
      for (const m2 of MEMBERS) if (m2.id !== p.id) await enviar(m2.id, {title: quem, body: 'Estou no mercado, família! Me digam o que está faltando em casa.', tag: 'mercado-' + p.mercado});
      await fetch(`${BASE}/perfis/${p.id}?key=${KEY}&updateMask.fieldPaths=mercadoAvisado`, {method: 'PATCH', headers: {'content-type': 'application/json'},
        body: JSON.stringify({fields: {mercadoAvisado: {integerValue: String(p.mercado)}}})});
    }

    // troca do dia de lavar roupa: avisa quem precisa responder, e depois quem pediu
    const trocas = await listar('trocas').catch(() => []);
    const DIA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
    const marcarTroca = campo => id => fetch(`${BASE}/trocas/${id}?key=${KEY}&updateMask.fieldPaths=${campo}`, {
      method: 'PATCH', headers: {'content-type': 'application/json'}, body: JSON.stringify({fields: {[campo]: {booleanValue: true}}})});
    for (const x of trocas) {
      const de = memberById(x.de), para = memberById(x.para); if (!de || !para) continue;
      if (x.status === 'pendente' && !x.notificado) {
        await enviar(para.id, {title: `${de.name} quer trocar o dia de lavar roupa`, body: `Você fica com a ${DIA[x.diaDe]} e ${de.name} com a sua ${DIA[x.diaPara]}. Toque pra responder.`, tag: 'troca-' + x.id});
        await marcarTroca('notificado')(x.id);
      } else if (x.status !== 'pendente' && !x.respAvisado) {
        await enviar(de.id, x.status === 'aceita'
          ? {title: `${para.name} aceitou a troca`, body: `Sua roupa agora é na ${DIA[x.diaPara]}.`, tag: 'troca-' + x.id}
          : {title: `${para.name} recusou a troca`, body: `Sua roupa continua na ${DIA[x.diaDe]}.`, tag: 'troca-' + x.id});
        await marcarTroca('respAvisado')(x.id);
      }
    }

    // 2) lembrete perto do horário: ~30 min antes, pra quem vai fazer (ou pra todos, se for "qualquer um")
    const lembrar = tasks.filter(t => t.freq === 'unica' && t.hora && t.date === todayKey() && !t.lembrado && !doneIds.has(doneId(t)) && perto(t));
    for (const t of lembrar) {
      const quem = memberById(t.resp), para = quem ? [quem] : MEMBERS;
      const [h, mi] = t.hora.split(':').map(Number), passou = minAgora() >= h * 60 + mi;
      for (const m of para) await enviar(m.id, {title: passou ? 'Está na hora da sua obrigação' : 'Está quase na hora da sua obrigação', body: `${t.name} · às ${t.hora}`, tag: 'lembrete-' + t.id});
      await marcar(t.id, 'lembrado');
    }
  }
}

main().catch(e => { console.error(e); process.exit(1); });
