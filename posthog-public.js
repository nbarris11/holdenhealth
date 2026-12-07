/* Anonymous replay with password fields hidden, plus anonymous lead events, for the production public website. */
(function () {
  'use strict';
  if (!['holden.health', 'www.holden.health'].includes(window.location.hostname)) return;
  if (window.parent !== window || new URLSearchParams(window.location.search).has('holden-editor')) return;

  // Lead events. Only these names, the page path, allowlisted campaign tags and
  // fixed labels are sent: never names, emails, messages or form answers.
  var LEAD_EVENTS = ['consult_form_submitted', 'contact_form_submitted', 'signup_clicked', 'dropin_clicked'];
  var UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign'];
  var EXTRA_KEYS = ['format'];
  var UTM_STORE = 'holden_utm';
  var ready = false;
  var queued = [];
  function cleanTag(value) {
    value = String(value == null ? '' : value).trim().toLowerCase().slice(0, 64);
    return /^[a-z0-9._-]+$/.test(value) ? value : '';
  }
  function pickTags(source, keys) {
    var tags = {};
    keys.forEach(function (key) { var value = cleanTag(source && source[key]); if (value) tags[key] = value; });
    return tags;
  }
  // Campaign tags are read here, before before_send strips query strings from URLs,
  // and kept for this browser session only.
  (function rememberCampaign() {
    var params = new URLSearchParams(window.location.search);
    var found = pickTags({ utm_source: params.get('utm_source'), utm_medium: params.get('utm_medium'), utm_campaign: params.get('utm_campaign') }, UTM_KEYS);
    if (!Object.keys(found).length) return;
    try { window.sessionStorage.setItem(UTM_STORE, JSON.stringify(found)); } catch (e) { /* storage unavailable */ }
  }());
  function campaignTags() {
    try { return pickTags(JSON.parse(window.sessionStorage.getItem(UTM_STORE) || '{}'), UTM_KEYS); } catch (e) { return {}; }
  }
  function sendLead(name, properties) {
    if (ready && window.posthog) window.posthog.capture(name, properties, { transport: 'sendBeacon' });
    else queued.push([name, properties]);
  }
  window.holdenTrack = function (name, extra) {
    if (LEAD_EVENTS.indexOf(name) === -1) return;
    var properties = Object.assign({ path: window.location.pathname }, campaignTags(), pickTags(extra, EXTRA_KEYS));
    sendLead(name, properties);
  };
  if (document.addEventListener) {
    document.addEventListener('click', function (event) {
      var link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
      if (!link) return;
      var href = String(link.href || '');
      if (/^https:\/\/portal\.holden\.health\/register(?:[\/?#]|$)/.test(href)) window.holdenTrack('signup_clicked');
      else if (/^https:\/\/portal\.holden\.health\/drop-in(?:[\/?#]|$)/.test(href)) window.holdenTrack('dropin_clicked');
    }, true);
  }

  if (window.posthog || document.querySelector('script[data-holden-posthog-sdk]')) return;
  var sdk = document.createElement('script');
  sdk.async = true;
  sdk.src = 'https://us-assets.i.posthog.com/static/array.js';
  sdk.setAttribute('data-holden-posthog-sdk', 'true');
  sdk.onload = function () {
    if (!window.posthog) return;
    window.posthog.init("phc_yn24gppjuRNwzPTdoKhEYeQtd6TTpsq8SXqfmphPcEiZ", {
      api_host: 'https://us.i.posthog.com',
      defaults: '2026-01-30',
      autocapture: false,
      capture_pageview: 'history_change',
      capture_pageleave: true,
      capture_exceptions: false,
      capture_performance: false,
      enable_recording_console_log: false,
      disable_session_recording: false,
      disable_surveys: true,
      disable_conversations: true,
      person_profiles: 'never',
      persistence: 'sessionStorage',
      ip: false,
      mask_personal_data_properties: true,
      property_denylist: ['$set', '$set_once'],
      before_send: function (event) {
        if (!event) return event;
        Object.keys(event.properties).forEach(function (key) {
          if (/url|referrer/i.test(key) && typeof event.properties[key] === 'string') {
            event.properties[key] = event.properties[key].split(/[?#]/)[0];
          }
        });
        return event;
      },
      loaded: function (client) {
        client.capture('website_opened', { site: 'public' });
        ready = true;
        queued.splice(0).forEach(function (item) { client.capture(item[0], item[1], { transport: 'sendBeacon' }); });
      },
      session_recording: {
        maskAllInputs: false,
        maskInputOptions: { password: true },
        maskTextSelector: null,
        maskAllElementAttributes: false,
        blockSelector: 'input[type="password"], input[autocomplete="current-password"], input[autocomplete="new-password"], input[name*="password" i], input[id*="password" i]',
        recordHeaders: false,
        recordBody: false,
        captureCanvas: { recordCanvas: false },
        captureJsonLd: false,
        maskCapturedNetworkRequestFn: function () { return null; }
      }
    });
  };
  document.head.appendChild(sdk);
}());
