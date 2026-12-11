import api from '@forge/api';

/**
 * Curated Teamwork Graph queries (no Cypher registration needed, no propagation
 * wait). Both take a Jira work item ARI, not an issue key.
 *
 * The edge's `kinds` argument decides the direction:
 *   BLOCKED_BY → work items that block the one passed in
 *   LINKED     → work items and Confluence pages linked to it
 */
const HIERARCHY_QUERY = `
  query AirworthinessRadarHierarchy($id: ID!) {
    jiraWorkItemHierarchy(id: $id) {
      edges {
        node {
          __typename
          ... on JiraWorkItem {
            id
            key
            summary
            webUrl
            status {
              name
              statusCategory {
                key
                name
              }
            }
          }
          ... on ConfluencePage {
            id
            title
          }
        }
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;

const HIERARCHY_QUERY_WITH_KINDS = `
  query AirworthinessRadarHierarchy($id: ID!, $kinds: [JiraWorkItemHierarchyKind!]) {
    jiraWorkItemHierarchy(id: $id, kinds: $kinds) {
      edges {
        node {
          __typename
          ... on JiraWorkItem {
            id
            key
            summary
            webUrl
            status {
              name
              statusCategory {
                key
                name
              }
            }
          }
          ... on ConfluencePage {
            id
            title
          }
        }
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;

export function createTwgService() {
  return {
    enabled: true,

    /**
     * @param {string} issueAri ari:cloud:jira:<cloudId>:issue/<id>
     * @param {string[]} kinds CHILD | PARENT | BLOCKS | BLOCKED_BY | LINKED
     * @returns {Promise<object[]>} graph nodes
     */
    async hierarchy(issueAri, kinds) {
      const query = kinds && kinds.length ? HIERARCHY_QUERY_WITH_KINDS : HIERARCHY_QUERY;
      const variables = kinds && kinds.length ? { id: issueAri, kinds } : { id: issueAri };
      const { data, errors } = await api.asUser().requestTeamworkGraph(query, variables);
      if (errors && errors.length) {
        throw new Error(errors.map((error) => error.message).join('; '));
      }
      const connection = data && data.jiraWorkItemHierarchy;
      if (!connection) return [];
      return (connection.edges || []).map((edge) => edge.node).filter(Boolean);
    },
  };
}
