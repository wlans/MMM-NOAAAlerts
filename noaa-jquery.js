/* Keep a reference to the jQuery that jQuery.Marquee was attached to, in case
 * another module later loads a different jQuery over window.jQuery. */
var NOAAjQuery = window.jQuery && window.jQuery.fn && window.jQuery.fn.marquee ? window.jQuery : null;
