// Takes anything that could point to a person out of text before it is logged:
// email addresses, session tokens and long numbers such as phone or card numbers.
export function scrub(text: string) {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [token]')
    .replace(/\d[\d\s-]{6,}\d/g, '[number]');
}

// "/s/north/book?service=1#x" becomes "/s/north/book"
export const pathOnly = (path: string) => path.split(/[?#]/)[0];
