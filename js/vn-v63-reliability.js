/* VNmessenger v63 (Stage 4): reliability extras.
   - clears the v63 signed-link flag on sign-out
   - collects Content-Security-Policy report-only violations so the health check can show them
   - health check line for the security policy */
(function () {
  'use strict';
  if (window.VN63R) return;
  var W = window, viol = [];
  W.addEventListener('securitypolicyviolation', function (e) {
    if (viol.length < 50) viol.push((e.violatedDirective || '') + ' ' + String(e.blockedURI || '').slice(0, 80));
  });
  function wrapSignOut() {
    if (typeof W.clearSession !== 'function' || W.clearSession.__v63) return false;
    var orig = W.clearSession;
    W.clearSession = function () {
      var r = orig.apply(this, arguments);
      try { sessionStorage.removeItem('vn63_pm'); } catch (_) {}
      return r;
    };
    W.clearSession.__v63 = 1; return true;
  }
  function extendHealth() {
    if (!W.VNQA || VNQA.__v63r) return false;
    var orig = VNQA.run;
    VNQA.run = async function () {
      var out = await orig.apply(this, arguments);
      try {
        out.push({ id: 'v63csp', label: 'Security policy (report only)', state: viol.length ? 'warn' : 'ok',
          detail: viol.length ? viol.length + ' blocked item(s) would be refused when the policy is enforced: ' + viol.slice(0, 5).join('; ') : 'Nothing would be blocked.' });
      } catch (_) {}
      try {
        var on = !!(W.VNMedia && VNMedia.enabled && VNMedia.enabled());
        out.push({ id: 'v64media', label: 'Private media', state: 'ok', detail: on ? 'On: photos, voice notes, avatars and downloads use short-lived signed links.' : 'Off (media links are public). Turn it on in the admin console only after the two-account test; see docs/APPLY_029.md.' });
      } catch (_) {}
      return out;
    };
    VNQA.__v63r = 1; return true;
  }
  VN.when(function () { var a = wrapSignOut(), b = extendHealth(); return a && b; }, function () {}, { max: 30000 });
  W.VN63R = { violations: function () { return viol.slice(); } };
})();
