/* بوكسر — demo interactions */
(function () {
  'use strict';

  var WA_NUMBER = '201275844925';
  var WA_TEXT = 'أهلاً بوكسر، عايز أستفسر عن ...';
  var waHref = 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(WA_TEXT);

  ['heroWa', 'orderWa', 'floatWa'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.href = waHref;
  });

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- gallery: duplicate for a seamless loop ---------- */
  document.querySelectorAll('.gal-track').forEach(function (track) {
    track.innerHTML = track.innerHTML + track.innerHTML;
  });

  /* ---------- header, progress, floating button ---------- */
  var head = document.getElementById('head');
  var progress = document.getElementById('progress');
  var floatWa = document.getElementById('floatWa');
  var heroMedia = document.getElementById('heroMedia');
  var heroImg = heroMedia ? heroMedia.querySelector('img') : null;

  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      var y = window.scrollY || window.pageYOffset;
      var h = document.documentElement.scrollHeight - window.innerHeight;

      if (head) head.classList.toggle('is-stuck', y > window.innerHeight * 0.72);
      if (progress) progress.style.width = (h > 0 ? (y / h) * 100 : 0) + '%';
      if (floatWa) floatWa.classList.toggle('is-in', y > window.innerHeight * 0.55);

      if (heroImg && !reduce && y < window.innerHeight * 1.3) {
        heroImg.style.transform = 'translate3d(0,' + Math.min(46, y * 0.09).toFixed(1) + 'px,0)';
      }
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- reveal on scroll ---------- */
  var revealEls = Array.prototype.slice.call(document.querySelectorAll('.reveal'));
  revealEls.forEach(function (el) {
    var siblings = Array.prototype.slice.call(el.parentNode.children).filter(function (c) {
      return c.classList && c.classList.contains('reveal');
    });
    var i = siblings.indexOf(el);
    el.style.transitionDelay = Math.min(i, 5) * 70 + 'ms';
  });

  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.12 });
    revealEls.forEach(function (el) { io.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add('in'); });
  }

  /* ---------- branches map ---------- */
  var BRANCHES = [
    { city: 'cairo', n: '٠١', name: 'جسر السويس', area: '١١٦أ — الزيتون، القاهرة', lat: 30.0958948, lng: 31.311179 },
    { city: 'alex', n: '٠٢', name: 'العطارين', area: 'العطارين، الإسكندرية', lat: 31.2220208, lng: 29.9809073 },
    { city: 'alex', n: '٠٣', name: 'جليم', area: 'جليم، الإسكندرية', lat: 31.2396273, lng: 29.9602764 },
    { city: 'alex', n: '٠٤', name: 'كفر عبده', area: 'كفر عبده، الإسكندرية', lat: 31.2245908, lng: 29.9551207 },
    { city: 'alex', n: '٠٥', name: 'عزبة فارون', area: 'عزبة فارون، الإسكندرية', lat: 31.2495732, lng: 30.0140944 },
    { city: 'alex', n: '٠٦', name: 'سيدي بشر', area: 'سيدي بشر، الإسكندرية', lat: 31.2555336, lng: 29.9832 }
  ];

  var rows = Array.prototype.slice.call(document.querySelectorAll('.branch-row'));
  var mapEl = document.getElementById('map');
  var map = null;
  var markers = [];
  var currentCity = 'alex';

  function initMap() {
    if (map || !mapEl || typeof L === 'undefined') return;

    map = L.map(mapEl, {
      scrollWheelZoom: false,
      zoomControl: true,
      attributionControl: true,
      tap: true
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);

    BRANCHES.forEach(function (b, i) {
      var icon = L.divIcon({
        className: 'pin-wrap',
        html: '<div class="pin">' + b.n + '</div>',
        iconSize: [26, 26],
        iconAnchor: [13, 13],
        popupAnchor: [0, -14]
      });
      var m = L.marker([b.lat, b.lng], { icon: icon, title: b.name }).addTo(map);
      m.bindPopup('<b>' + b.name + '</b>' + b.area);
      m.on('click', function () { highlight(i); });
      markers.push(m);
    });

    setCity(currentCity, true);
  }

  function setCity(city, silent) {
    currentCity = city;
    document.querySelectorAll('.tab').forEach(function (t) {
      t.classList.toggle('is-on', t.getAttribute('data-city') === city);
    });
    if (!map) return;

    var pts = markers.filter(function (m, i) { return BRANCHES[i].city === city; });
    var group = L.featureGroup(pts);
    map.fitBounds(group.getBounds(), { padding: [46, 46], maxZoom: 14 });

    if (!silent) map.closePopup();
  }

  function highlight(i) {
    var b = BRANCHES[i];
    if (b.city !== currentCity) setCity(b.city, true);
    markers.forEach(function (m, k) {
      var pin = m.getElement() && m.getElement().querySelector('.pin');
      if (pin) pin.classList.toggle('is-hot', k === i);
    });
    rows.forEach(function (r, k) { r.classList.toggle('is-active', k === i); });
    if (map) {
      map.flyTo([b.lat, b.lng], Math.max(map.getZoom(), 14), { duration: reduce ? 0 : 0.8 });
      markers[i].openPopup();
    }
  }

  if (mapEl) {
    if ('IntersectionObserver' in window) {
      var mio = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) { initMap(); mio.disconnect(); }
        });
      }, { rootMargin: '220px' });
      mio.observe(mapEl);
    } else {
      initMap();
    }
  }

  document.querySelectorAll('.tab').forEach(function (t) {
    t.addEventListener('click', function () {
      initMap();
      setCity(t.getAttribute('data-city'));
      rows.forEach(function (r) { r.classList.remove('is-active'); });
    });
  });

  rows.forEach(function (row, i) {
    ['mouseenter', 'focus'].forEach(function (evt) {
      row.addEventListener(evt, function () {
        if (!map) return;
        var b = BRANCHES[i];
        if (b.city !== currentCity) setCity(b.city, true);
        markers.forEach(function (m, k) {
          var pin = m.getElement() && m.getElement().querySelector('.pin');
          if (pin) pin.classList.toggle('is-hot', k === i);
        });
      });
    });
    row.addEventListener('mouseleave', function () {
      markers.forEach(function (m) {
        var pin = m.getElement() && m.getElement().querySelector('.pin');
        if (pin) pin.classList.remove('is-hot');
      });
    });
  });
})();
