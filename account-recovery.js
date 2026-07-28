/* ══════════════════════════════════════════════════════════════════════════
   ASCENTRA — Account & Login Recovery module
   ──────────────────────────────────────────────────────────────────────────
   Purpose: make every account reachable through MORE THAN ONE login method,
   so nobody is ever locked out because a single Google account is blocked,
   lost, or changed. This is the same pattern big platforms use:

     • The ACCOUNT ID never changes.
     • Login methods (Google / email OTP / phone OTP) can be added or swapped
       ON TOP of the same account — never creating a duplicate.

   Requires: a Supabase client already created on the page.
   It auto-detects your existing client from window.__ascentraSb /
   window._supabaseInstance / window._sb, so you don't pass anything in.

   Drop this <script> in AFTER your existing Supabase init script on both
   seller.html and index.html.
   ═════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  // ── Find the Supabase client the page already created ──────────────────
  function sb() {
    const c = window.__ascentraSb || window._supabaseInstance || window._sb;
    if (!c) throw new Error('Supabase not ready yet');
    return c;
  }

  const digitsPhone = (p) => '+91' + String(p || '').replace(/\D/g, '');

  // ── The recovery API ───────────────────────────────────────────────────
  const AccountRecovery = {

    /* Return the list of login methods currently linked to THIS account.
       e.g. [{provider:'google', identity_data:{email:...}}, {provider:'email'}] */
    getIdentities: async () => {
      const { data, error } = await sb().auth.getUserIdentities();
      if (error) throw error;
      return (data && data.identities) || [];
    },

    /* Human-readable summary of how this account can be signed into. */
    getLoginMethods: async () => {
      const { data: { user } } = await sb().auth.getUser();
      if (!user) return [];
      const ids = await AccountRecovery.getIdentities();
      const methods = ids.map((i) => {
        if (i.provider === 'google') {
          return { type: 'google', label: 'Google', detail: (i.identity_data && i.identity_data.email) || '', id: i.identity_id };
        }
        if (i.provider === 'email') {
          return { type: 'email', label: 'Email code', detail: user.email || '', id: i.identity_id };
        }
        if (i.provider === 'phone') {
          return { type: 'phone', label: 'Phone code', detail: user.phone || '', id: i.identity_id };
        }
        return { type: i.provider, label: i.provider, detail: '', id: i.identity_id };
      });
      // Phone is stored on the user, not always as a separate identity — surface it.
      if (user.phone && !methods.some((m) => m.type === 'phone')) {
        methods.push({ type: 'phone', label: 'Phone code', detail: user.phone, id: null });
      }
      return methods;
    },

    /* LINK a Google login to the CURRENT account (does NOT make a new account).
       Use this when a seller wants Google as a backup way in. */
    linkGoogle: async (redirectTo) => {
      const { error } = await sb().auth.linkIdentity({
        provider: 'google',
        options: { redirectTo: redirectTo || window.location.href }
      });
      if (error) throw error;
    },

    /* Unlink a login method (only allowed if at least one other remains). */
    unlink: async (identity) => {
      const { error } = await sb().auth.unlinkIdentity(identity);
      if (error) throw error;
    },

    /* ── CHANGE EMAIL — the safe, self-serve way (no SQL, no admin, no dupes) ──
       Supabase sends a confirmation link to the NEW address. The account only
       switches once that link is clicked. Same account ID throughout. */
    changeEmail: async (newEmail) => {
      const { data, error } = await sb().auth.updateUser({ email: newEmail.trim() });
      if (error) throw error;
      return data; // confirmation email now sent to newEmail
    },

    /* ── ADD / CHANGE PHONE — sends an OTP to the new number ──
       Step 1: request the change. Supabase texts a code to the new number. */
    startPhoneChange: async (phone) => {
      const { data, error } = await sb().auth.updateUser({ phone: digitsPhone(phone) });
      if (error) throw error;
      return data;
    },
    /* Step 2: confirm the new number with the code that was texted. */
    confirmPhoneChange: async (phone, token) => {
      const { data, error } = await sb().auth.verifyOtp({
        phone: digitsPhone(phone), token: String(token).trim(), type: 'phone_change'
      });
      if (error) throw error;
      return data;
    },

    /* ── SET / CHANGE PASSWORD — gives a password backup login ── */
    setPassword: async (password) => {
      const { data, error } = await sb().auth.updateUser({ password });
      if (error) throw error;
      return data;
    }
  };

  window.AccountRecovery = AccountRecovery;

  /* ════════════════════════════════════════════════════════════════════════
     UI RENDERER — paints the "Login & security" panel into any container.
     Call: AccountRecovery.renderPanel('#some-container-id')
     Styling piggybacks on your existing .form-input / .btn classes, with a
     few scoped styles injected once so it looks native on both pages.
     ════════════════════════════════════════════════════════════════════════ */
  let stylesInjected = false;
  function injectStyles() {
    if (stylesInjected) return;
    stylesInjected = true;
    const css = `
      .acc-sec{margin-bottom:1rem;}
      .acc-sec:last-child{margin-bottom:0;}
      .acc-label{font-size:.7rem;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:#9a8f7d;margin-bottom:.5rem;}
      .acc-method{display:flex;align-items:center;gap:.6rem;padding:.55rem .7rem;border:1px solid rgba(0,0,0,.08);border-radius:9px;margin-bottom:.5rem;background:#fff;}
      .acc-method-ico{width:26px;height:26px;border-radius:7px;display:flex;align-items:center;justify-content:center;font-size:.85rem;background:rgba(201,168,76,.12);flex:0 0 auto;}
      .acc-method-body{flex:1;min-width:0;}
      .acc-method-name{font-size:.76rem;font-weight:600;color:#2a2620;}
      .acc-method-detail{font-size:.66rem;color:#8a8172;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
      .acc-method-badge{font-size:.56rem;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:#3c9a5f;background:rgba(60,154,95,.12);padding:2px 7px;border-radius:20px;}
      .acc-mini{display:inline-flex;align-items:center;gap:.35rem;font-size:.68rem;font-weight:600;padding:.38rem .7rem;border-radius:8px;border:1px solid rgba(201,168,76,.35);background:rgba(201,168,76,.08);color:#9a7d1e;cursor:pointer;transition:all .18s;}
      .acc-mini:hover{background:rgba(201,168,76,.18);}
      .acc-mini.ghost{border-color:rgba(0,0,0,.12);background:transparent;color:#8a8172;}
      .acc-mini.ghost:hover{border-color:rgba(240,120,90,.4);color:#e0603a;}
      .acc-form{margin-top:.5rem;padding:.75rem;background:#faf8f2;border:1px solid rgba(201,168,76,.2);border-radius:10px;}
      .acc-form input{width:100%;padding:.5rem .65rem;font-size:.78rem;border:1px solid rgba(0,0,0,.12);border-radius:8px;margin-bottom:.5rem;font-family:inherit;box-sizing:border-box;}
      .acc-form input:focus{outline:none;border-color:rgba(201,168,76,.6);}
      .acc-row{display:flex;gap:.5rem;}
      .acc-row .acc-mini{flex:1;justify-content:center;}
      .acc-hint{font-size:.64rem;color:#9a8f7d;line-height:1.5;margin-top:.35rem;}
      .acc-note{font-size:.64rem;color:#8a8172;line-height:1.6;margin-top:.6rem;padding-top:.6rem;border-top:1px dashed rgba(0,0,0,.1);}
    `;
    const s = document.createElement('style');
    s.textContent = css;
    document.head.appendChild(s);
  }

  // Small toast fallback (uses your page's toast() if it exists)
  function say(msg, isErr) {
    if (typeof window.toast === 'function') return window.toast(msg, !!isErr);
    alert(msg);
  }

  const ICONS = { google: 'G', email: '✉️', phone: '📱', password: '🔑' };

  AccountRecovery.renderPanel = async function (selector) {
    injectStyles();
    const host = typeof selector === 'string' ? document.querySelector(selector) : selector;
    if (!host) return;
    host.innerHTML = '<div class="acc-hint">Loading your login methods…</div>';

    let methods = [];
    try { methods = await AccountRecovery.getLoginMethods(); }
    catch (e) { host.innerHTML = '<div class="acc-hint">Could not load account info. Please refresh.</div>'; return; }

    const hasGoogle = methods.some((m) => m.type === 'google');
    const hasPhone = methods.some((m) => m.type === 'phone' && m.detail);
    const canRemove = methods.length > 1;

    let html = '';

    // ─ Current login methods ─
    html += '<div class="acc-sec"><div class="acc-label">Ways you can sign in</div>';
    if (!methods.length) {
      html += '<div class="acc-hint">No login methods found.</div>';
    } else {
      methods.forEach((m) => {
        html += `<div class="acc-method">
          <div class="acc-method-ico">${ICONS[m.type] || '•'}</div>
          <div class="acc-method-body">
            <div class="acc-method-name">${m.label}</div>
            <div class="acc-method-detail">${m.detail || '—'}</div>
          </div>
          <span class="acc-method-badge">Active</span>
        </div>`;
      });
    }
    html += `<div class="acc-hint">Having more than one way in means you never get locked out if one method stops working.</div></div>`;

    // ─ Add backup: Google link ─
    if (!hasGoogle) {
      html += `<div class="acc-sec">
        <button class="acc-mini" onclick="AccountRecovery._ui.linkGoogle()">
          <span>G</span> Link a Google account as backup
        </button>
      </div>`;
    }

    // ─ Add / change phone ─
    html += `<div class="acc-sec">
      <div class="acc-label">${hasPhone ? 'Change phone number' : 'Add a phone number (backup login)'}</div>
      <button class="acc-mini ghost" onclick="AccountRecovery._ui.togglePhone()">📱 ${hasPhone ? 'Update phone' : 'Add phone'}</button>
      <div class="acc-form" id="acc-phone-form" style="display:none;">
        <div id="acc-phone-step1">
          <input type="tel" id="acc-phone-input" placeholder="10-digit mobile number" />
          <button class="acc-mini" style="width:100%;justify-content:center;" onclick="AccountRecovery._ui.sendPhoneCode()">Send code</button>
        </div>
        <div id="acc-phone-step2" style="display:none;">
          <input type="text" id="acc-phone-otp" placeholder="Enter 6-digit code" />
          <button class="acc-mini" style="width:100%;justify-content:center;" onclick="AccountRecovery._ui.confirmPhone()">Confirm number</button>
        </div>
        <div class="acc-hint">We'll text a code to confirm it's really you. (Needs SMS enabled in Supabase.)</div>
      </div>
    </div>`;

    // ─ Change email ─
    html += `<div class="acc-sec">
      <div class="acc-label">Change email</div>
      <button class="acc-mini ghost" onclick="AccountRecovery._ui.toggleEmail()">✉️ Change email address</button>
      <div class="acc-form" id="acc-email-form" style="display:none;">
        <input type="email" id="acc-email-input" placeholder="new-email@gmail.com" />
        <button class="acc-mini" style="width:100%;justify-content:center;" onclick="AccountRecovery._ui.changeEmail()">Send confirmation link</button>
        <div class="acc-hint">A confirmation link is sent to the new address. Your email only changes after you click it — the account and all your data stay exactly the same.</div>
      </div>
    </div>`;

    // ─ Set a password (optional backup) ─
    html += `<div class="acc-sec">
      <div class="acc-label">Password (optional backup login)</div>
      <button class="acc-mini ghost" onclick="AccountRecovery._ui.togglePassword()">🔑 Set / change password</button>
      <div class="acc-form" id="acc-pw-form" style="display:none;">
        <input type="password" id="acc-pw-input" placeholder="New password (min 6 characters)" />
        <button class="acc-mini" style="width:100%;justify-content:center;" onclick="AccountRecovery._ui.setPassword()">Save password</button>
        <div class="acc-hint">Lets you sign in with email + password if every other method fails.</div>
      </div>
    </div>`;

    html += `<div class="acc-note">Your account is identified by a permanent ID, not by any single email or login. Adding backups here means losing access to one method never loses your shop or data.</div>`;

    host.innerHTML = html;
  };

  // ── UI event handlers (kept on the namespace so inline onclick works) ──
  AccountRecovery._ui = {
    _toggle(id) {
      const el = document.getElementById(id);
      if (el) el.style.display = el.style.display === 'none' ? 'block' : 'none';
    },
    togglePhone() { this._toggle('acc-phone-form'); },
    toggleEmail() { this._toggle('acc-email-form'); },
    togglePassword() { this._toggle('acc-pw-form'); },

    async linkGoogle() {
      try { await AccountRecovery.linkGoogle(); }
      catch (e) { say(e.message || 'Could not start Google linking', true); }
    },

    async sendPhoneCode() {
      const p = document.getElementById('acc-phone-input').value.trim();
      if (p.replace(/\D/g, '').length < 10) return say('Enter a valid 10-digit number', true);
      try {
        await AccountRecovery.startPhoneChange(p);
        document.getElementById('acc-phone-step1').style.display = 'none';
        document.getElementById('acc-phone-step2').style.display = 'block';
        say('Code sent to your phone');
      } catch (e) { say(e.message || 'Could not send code — check SMS setup in Supabase', true); }
    },
    async confirmPhone() {
      const p = document.getElementById('acc-phone-input').value.trim();
      const t = document.getElementById('acc-phone-otp').value.trim();
      try {
        await AccountRecovery.confirmPhoneChange(p, t);
        say('Phone number confirmed ✓');
        AccountRecovery.renderPanel(document.getElementById('acc-panel-host') ? '#acc-panel-host' : '.acc-panel-host');
      } catch (e) { say('Invalid or expired code — try again', true); }
    },

    async changeEmail() {
      const em = document.getElementById('acc-email-input').value.trim();
      if (!em.includes('@')) return say('Enter a valid email', true);
      try {
        await AccountRecovery.changeEmail(em);
        say('Confirmation link sent to ' + em + ' — click it to finish');
      } catch (e) { say(e.message || 'Could not change email', true); }
    },

    async setPassword() {
      const pw = document.getElementById('acc-pw-input').value;
      if (!pw || pw.length < 6) return say('Password must be at least 6 characters', true);
      try {
        await AccountRecovery.setPassword(pw);
        say('Password saved ✓ You can now sign in with email + password too');
        document.getElementById('acc-pw-input').value = '';
      } catch (e) { say(e.message || 'Could not save password', true); }
    }
  };
})();
