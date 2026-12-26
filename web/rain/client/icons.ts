const drawings = {
  single:'M6 0h5v1h2v2h1v5h-2v2h-2v1H6v-1H4V8H3V3h1V1h2z M5 4v3h1v1h5V7h1V4z M7 5h1v2H7z M10 5h1v2h-1z M3 11h3v1h4v-1h3v1h2v2h1v2H0v-2h1v-2h2z',
  duo:'M3 2h4v1h1v5H7v1H3V8H2V3h1z M10 4h3v1h1v4h-1v1h-3V9H9V5h1z M2 10h6v1h1v1h1v3H0v-3h1v-1h1z M10 11h4v1h1v1h1v2h-5v-3h-1z',
  online:'M5 0h6v1h2v2h2v2h1v6h-1v2h-2v2h-2v1H5v-1H3v-2H1v-2H0V5h1V3h2V1h2z M7 2v2H6v3h4V4H9V2z M4 3H3v2H2v2h2V5h1V3z M11 3v2h1v2h2V5h-1V3z M2 9v2h1v2h2v-2H4V9z M6 9v3h1v2h2v-2h1V9z M12 9v2h-1v2h2v-2h1V9z',
  book:'M0 2h2V1h4v1h1v1h2V2h1V1h4v1h2v12h-6v1H6v-1H0z M2 4v8h4v1h1V5H6V4z M9 5v8h1v-1h4V4h-4v1z',
  gear:'M6 0h4v2h2V1h2v1h1v2h-1v2h2v4h-2v2h1v2h-1v1h-2v-1h-2v2H6v-2H4v1H2v-1H1v-2h1v-2H0V6h2V4H1V2h1V1h2v1h2z M6 5v1H5v4h1v1h4v-1h1V6h-1V5z',
  sound:'M0 5h3V4h1V3h1V2h1V1h2v14H6v-1H5v-1H4v-1H3v-1H0z M10 5h1v1h1v4h-1v1h-1V9h1V7h-1z M12 2h1v1h1v1h1v2h1v4h-1v2h-1v1h-1v1h-1v-2h1v-2h1V6h-1V4h-1z',
  mute:'M0 5h3V4h1V3h1V2h1V1h2v14H6v-1H5v-1H4v-1H3v-1H0z M10 5h2v1h2V5h2v2h-1v2h1v2h-2v-1h-2v1h-2V9h1V7h-1z',
  expand:'M1 1h5v2H3v3H1z M10 1h5v5h-2V3h-3z M1 10h2v3h3v2H1z M13 10h2v5h-5v-2h3z',
  collapse:'M4 1h2v5H1V4h3z M10 1h2v3h3v2h-5z M1 10h5v5H4v-3H1z M10 10h5v2h-3v3h-2z',
  play:'M3 1h2v1h2v1h2v1h2v1h2v2h2v2h-2v2h-2v1H9v1H7v1H5v1H3z',
  next:'M4 1h3v2h2v2h2v2h2v2h-2v2H9v2H7v2H4v-3h2v-2h2V9h1V7H8V6H6V4H4z',
  back:'M6 1h2v3H6v2H4v1h12v2H4v1h2v2h2v3H6v-2H4v-2H2V9H0V7h2V5h2V3h2z',
  close:'M2 1h2v2h2v2h1v1h2V5h1V3h2V1h2v3h-1v2h-2v1h-1v2h1v1h2v2h1v3h-2v-2h-2v-2H9v-1H7v1H6v2H4v2H2v-3h1v-2h2V9h1V7H5V6H3V4H2z',
  pause:'M3 2h4v12H3z M10 2h4v12h-4z',
  mail:'M0 2h16v12H0z M2 4v1h2v1h2v1h4V6h2V5h2V4z M2 7v5h12V7h-2v1h-2v1H6V8H4V7z',
  check:'M1 8h2v2h2v1h1V9h2V7h2V5h2V3h3v3h-2v2h-2v2H9v2H7v2H4v-1H3v-2H1z',
  copy:'M1 0h10v2H3v9H1z M5 4h10v12H5z M7 6v8h6V6z',
  port:'M6 0h4v2h1v3h-1v1H9v6h3v-2h-2V8h6v5h-2v1h-3v1H9v1H7v-1H5v-1H2v-1H0V8h6v2H4v2h3V6H6V5H5V2h1z M7 2v2h2V2z',
  lock:'M5 1h6v1h1v1h1v4h2v8H1V7h2V3h1V2h1z M6 3v1H5v3h6V4h-1V3z M7 9v3h2V9z',
  star:'M7 0h2v3h2v2h5v2h-2v2h-2v3h1v3h-2v-1H9v-1H7v1H5v1H3v-3h1V9H2V7H0V5h5V3h2z',
  endless:'M2 4h4v1h1v1h2V5h1V4h4v1h1v1h1v4h-1v1h-1v1h-4v-1H9v-1H7v1H6v1H2v-1H1v-1H0V6h1V5h1z M3 6v1H2v2h1v1h2V9h1V7H5V6z M11 6v1h-1v2h1v1h2V9h1V7h-1V6z'
}
export type Icon = keyof typeof drawings
export function icon(id: Icon) {
  return '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor" fill-rule="evenodd" shape-rendering="crispEdges"><path d="'+drawings[id]+'"/></svg>'
}
