/**
 * Atlassian Document Format → plain text.
 *
 * Jira Cloud's REST API returns `fields.description` as an ADF document, while
 * Teamwork Graph returns the same field as a string. Both paths end up as text
 * here, because the airworthiness metadata block is authored by engineers as
 * text inside the description.
 */
export function adfToText(node) {
  if (node === null || node === undefined) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(adfToText).join('');

  const type = node.type;
  const children = node.content ? node.content.map(adfToText).join('') : '';

  if (type === 'text') return node.text || '';
  if (type === 'hardBreak') return '\n';
  if (
    type === 'paragraph' ||
    type === 'heading' ||
    type === 'codeBlock' ||
    type === 'blockquote' ||
    type === 'listItem' ||
    type === 'tableRow'
  ) {
    return `${children}\n`;
  }
  return children;
}

export function adfToPlain(description) {
  if (typeof description === 'string') return description;
  return adfToText(description);
}
