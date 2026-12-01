/* 管理画面の認証 (静的サイト用)
 * - 認証情報は PBKDF2-SHA256 のハッシュだけを保存し、パスワード自体は保存しません。
 * - docs/admin-auth.json があればそれを使用 (npm run admin:auth で作成)。
 *   無ければ初回アクセス時にこのブラウザで管理者を登録します。
 * - ブラウザ内の認証のため、サーバー型の認証ほど強固ではありません。
 *   公開データの書き換えには GitHub の権限が必要です。 */
const Auth = (() => {
  const ITER = 210000;
  const LOCAL_KEY = 'ttjp-admin-auth';
  const SESSION_KEY = 'ttjp-admin-session';
  const FAIL_KEY = 'ttjp-admin-fail';
  const SESSION_MS = 30 * 60 * 1000;

  const hex = (buf) =>
    [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const rnd = () => hex(crypto.getRandomValues(new Uint8Array(16)));

  async function derive(id, password, salt, iter) {
    if (!window.crypto?.subtle)
      throw new Error('このブラウザでは認証機能を使用できません (HTTPS が必要です)');
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(`${id}\n${password}`),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: enc.encode(salt), iterations: iter, hash: 'SHA-256' },
      key,
      256,
    );
    return hex(bits);
  }

  const same = (a, b) => {
    if (a.length !== b.length) return false;
    let d = 0;
    for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return d === 0;
  };

  async function config() {
    try {
      const r = await fetch('admin-auth.json', { cache: 'no-store' });
      if (r.ok) {
        const c = await r.json();
        if (c && c.hash && c.salt) return { ...c, source: 'file' };
      }
    } catch {
      /* ファイルなし */
    }
    try {
      const c = JSON.parse(localStorage.getItem(LOCAL_KEY));
      if (c && c.hash) return { ...c, source: 'local' };
    } catch {
      /* 未登録 */
    }
    return null;
  }

  const isIn = () => {
    const t = Number(sessionStorage.getItem(SESSION_KEY));
    return t > Date.now();
  };
  const touch = () => sessionStorage.setItem(SESSION_KEY, String(Date.now() + SESSION_MS));
  const logout = () => sessionStorage.removeItem(SESSION_KEY);

  const fails = () => {
    try {
      return JSON.parse(localStorage.getItem(FAIL_KEY)) || { n: 0, until: 0 };
    } catch {
      return { n: 0, until: 0 };
    }
  };

  async function setup(id, password) {
    if (id.length < 4) return '会員IDは 4 文字以上にしてください';
    if (password.length < 10) return 'パスワードは 10 文字以上にしてください';
    const salt = rnd();
    const hash = await derive(id, password, salt, ITER);
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ salt, hash, iter: ITER }));
    touch();
    return '';
  }

  async function login(id, password) {
    const f = fails();
    if (f.until > Date.now())
      return `ログインの失敗が続いたため、${Math.ceil((f.until - Date.now()) / 1000)} 秒後に再試行してください`;
    const c = await config();
    if (!c) return '管理者が未登録です';
    const h = await derive(id, password, c.salt, c.iter || ITER);
    // ID は入力値から導出に含めるため、ID の違いもハッシュ不一致として扱う
    if (!same(h, c.hash)) {
      const n = f.n + 1;
      localStorage.setItem(
        FAIL_KEY,
        JSON.stringify({ n, until: n >= 5 ? Date.now() + Math.min(2 ** (n - 5), 60) * 30000 : 0 }),
      );
      return '会員IDまたはパスワードが違います';
    }
    localStorage.removeItem(FAIL_KEY);
    touch();
    return '';
  }

  /* ログイン画面を描画し、成功したら onOk を呼ぶ */
  async function gate(app, onOk) {
    if (isIn()) {
      touch();
      return onOk();
    }
    const c = await config();
    const first = !c;
    app.innerHTML = `<div class="authbox"><div class="authcard">
      <div class="authico">🔐</div>
      <h1>管理者ログイン</h1>
      <p class="muted">${first ? '初回のため、このブラウザの管理者を登録してください。' : '管理画面に入るには認証が必要です。'}</p>
      <form id="authform" autocomplete="on">
        <label>会員ID<input class="field" name="id" autocomplete="username" required inputmode="text" /></label>
        <label>パスワード<input class="field" type="password" name="pw" autocomplete="${first ? 'new-password' : 'current-password'}" required /></label>
        ${first ? '<label>パスワード (確認)<input class="field" type="password" name="pw2" autocomplete="new-password" required /></label>' : ''}
        <div class="err" id="autherr" role="alert"></div>
        <button class="go" type="submit">${first ? '登録してログイン' : 'ログイン'}</button>
      </form>
      <p class="muted">${first ? 'パスワードは 10 文字以上。ハッシュ化してこのブラウザにのみ保存されます。' : ''}</p>
    </div></div>`;
    const err = app.querySelector('#autherr');
    app.querySelector('#authform').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      const btn = f.querySelector('button');
      btn.disabled = true;
      err.textContent = '';
      try {
        let msg = '';
        if (first) {
          msg =
            f.pw.value !== f.pw2.value
              ? 'パスワードが一致しません'
              : await setup(f.id.value.trim(), f.pw.value);
        } else {
          msg = await login(f.id.value.trim(), f.pw.value);
        }
        if (msg) {
          err.textContent = msg;
          btn.disabled = false;
          return;
        }
        onOk();
      } catch (x) {
        err.textContent = x.message;
        btn.disabled = false;
      }
    };
  }

  return { gate, logout, isIn };
})();
