// Inline SVG sprite. Injected once at the top of the body by js/app.js.
// logo-palm is a filled 64x64 shape in one colour (currentColor), echoing the palm on the bakkie sign.
// i-* icons sit on a 24px grid with a 2px round stroke and use currentColor.
(function () {
  function sym(id, inner) {
    return '<symbol id="' + id + '" viewBox="0 0 24 24">' +
      '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      inner + '</g></symbol>';
  }

  window.ICONS =
    '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute">' +
    '<symbol id="logo-palm" viewBox="0 0 64 64">' +
    '<path fill="currentColor" d="M30 22 C30 36 29 50 27 62 H37 C35 50 34 36 34 22 Z"/>' +
    '<path fill="currentColor" d="M32 22 C24 10 12 10 6 16 C14 14 24 16 32 22 Z"/>' +
    '<path fill="currentColor" d="M32 22 C40 10 52 10 58 16 C50 14 40 16 32 22 Z"/>' +
    '<path fill="currentColor" d="M32 22 C22 16 10 22 6 32 C14 26 24 24 32 22 Z"/>' +
    '<path fill="currentColor" d="M32 22 C42 16 54 22 58 32 C50 26 40 24 32 22 Z"/>' +
    '<path fill="currentColor" d="M32 22 C28 12 30 6 32 2 C34 6 36 12 32 22 Z"/>' +
    '</symbol>' +

    sym('i-phone', '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>') +

    // Plain outlined speech bubble with a tail. Deliberately not the WhatsApp logo: no circle, no handset.
    sym('i-whatsapp', '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4 4v-4h-.5A2.5 2.5 0 0 1 4 13.5z"/><path d="M8.5 8.5h7M8.5 11.5h4"/>') +

    // Pine tree with a wedge cut at the foot of the trunk.
    sym('i-tree-felling', '<path d="M12 2.5l-5 7h3l-4 6h12l-4-6h3z"/><path d="M12 15.5V21"/><path d="M9.5 21h5"/><path d="M12 18l-2.5-1"/>') +

    // Cut log: top ellipse with a growth ring.
    sym('i-stump', '<ellipse cx="12" cy="7.5" rx="7" ry="3"/><path d="M5 7.5v9c0 1.7 3.1 3 7 3s7-1.3 7-3v-9"/><path d="M9.5 7.5c0-.7 1-1.2 2.5-1.2"/>') +

    // Pruning shears: two crossing blades and two handle loops.
    sym('i-shears', '<path d="M7.5 3l7 10.5"/><path d="M16.5 3l-7 10.5"/><circle cx="7" cy="18" r="3"/><circle cx="17" cy="18" r="3"/><path d="M8.5 15.5l1-2M15.5 15.5l-1-2"/>') +

    // Line-style palm, distinct from the filled logo-palm.
    sym('i-palm', '<path d="M12.5 21c0-4 .5-7 1-10.5"/><path d="M13.5 10.5C12 6.5 8 5 3.5 7"/><path d="M13.5 10.5C13.5 6.5 16 4 19 3.5"/><path d="M13.5 10.5c3-3 6-2.5 8 .5"/><path d="M13.5 10.5c-3 0-6 2-7.5 5"/>') +

    // Rolled turf: a roll on the left with a sheet unrolling to the right.
    sym('i-lawn-roll', '<circle cx="7" cy="12" r="4.5"/><circle cx="7" cy="12" r="1.5"/><path d="M7 7.5h13.5v9H7"/><path d="M13 12v1.5M17 12v1.5"/>') +

    // Garden refuse bag with a leaf.
    sym('i-refuse', '<path d="M8 7h8l2 3v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-9z"/><path d="M9 7c0-2 1.2-3.5 3-3.5S15 5 15 7"/><path d="M12 12c-2 1.2-2 4.2 0 5.5 2-1.3 2-4.3 0-5.5z"/>') +

    // Cleared plot: dashed boundary with a tick inside.
    sym('i-site-clear', '<rect x="3.5" y="3.5" width="17" height="17" rx="1" stroke-dasharray="3 3"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>') +

    sym('i-tick', '<path d="M5 12.5l4.5 4.5L19 7.5"/>') +
    sym('i-close', '<path d="M6 6l12 12M18 6L6 18"/>') +
    sym('i-arrow-left', '<path d="M19 12H5M11 6l-6 6 6 6"/>') +
    sym('i-arrow-right', '<path d="M5 12h14M13 6l6 6-6 6"/>') +
    sym('i-camera', '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>') +
    sym('i-alert', '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5"/><path d="M12 16.5v.5"/>') +
    sym('i-paperclip', '<path d="M20 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.5 3.5 0 0 1 5 5L10 17.5a2 2 0 0 1-3-3l7.5-7.5"/>') +
    sym('i-sliders', '<path d="M4 7h8M18 7h2M4 17h2M12 17h8"/><circle cx="15" cy="7" r="2.5"/><circle cx="9" cy="17" r="2.5"/>') +
    sym('i-spinner', '<path d="M12 3a9 9 0 1 0 9 9"/>') +
    '</svg>';
})();
