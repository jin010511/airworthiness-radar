import api, { route } from '@forge/api';

const PAGE_SIZE = 50;
const MAX_PAGES = 5;

function textToAdf(text) {
  return {
    type: 'doc',
    version: 1,
    content: text.split('\n').map((line) => ({
      type: 'paragraph',
      content: line.length ? [{ type: 'text', text: line }] : [],
    })),
  };
}

/**
 * Jira REST through the user's own permissions: the app never sees more than the
 * engineer looking at the screen.
 */
export function createJiraService() {
  async function searchOnce(jql, fields, nextPageToken) {
    // `route` encodes interpolated values, so `&` must stay outside them: one
    // template per case instead of concatenating a query fragment.
    const path = nextPageToken
      ? route`/rest/api/3/search/jql?jql=${jql}&fields=${fields.join(',')}&maxResults=${PAGE_SIZE}&nextPageToken=${nextPageToken}`
      : route`/rest/api/3/search/jql?jql=${jql}&fields=${fields.join(',')}&maxResults=${PAGE_SIZE}`;
    const response = await api.asUser().requestJira(path, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Jira search failed (${response.status}): ${body.slice(0, 300)}`);
    }
    return response.json();
  }

  return {
    async search(jql, fields) {
      let issues = [];
      let nextPageToken = null;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const body = await searchOnce(jql, fields, nextPageToken);
        issues = issues.concat(body.issues || []);
        nextPageToken = body.nextPageToken;
        if (!nextPageToken) break;
      }
      return issues;
    },

    async addComment(issueKey, text) {
      const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ body: textToAdf(text) }),
      });
      if (!response.ok) {
        const body = await response.text();
        throw new Error(`Could not comment on ${issueKey} (${response.status}): ${body.slice(0, 300)}`);
      }
      return response.json();
    },
  };
}
