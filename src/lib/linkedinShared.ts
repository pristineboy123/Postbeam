/** Pure LinkedIn helpers shared by server code and unit tests. */

export const LINKEDIN_SCOPES = ["openid", "profile", "w_member_social"];

/** Escape LinkedIn "little" text format reserved characters so captions
 * render literally. Hashtags written by the member (#tag) are converted to
 * LinkedIn's hashtag template so they stay clickable. */
export function escapeLinkedInCommentary(text: string): string {
  const hashtags: string[] = [];
  const withPlaceholders = text.replace(/#([\p{L}\p{N}_]+)/gu, (_m, tag: string) => {
    hashtags.push(tag);
    return `\u0000${hashtags.length - 1}\u0000`;
  });
  const escaped = withPlaceholders.replace(/([|{}@[\]()<>#\\*_~])/g, "\\$1");
  return escaped.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => `{hashtag|\\#|${hashtags[Number(i)]}}`);
}

export interface LinkedInUploadInstruction {
  uploadUrl: string;
  firstByte: number;
  lastByte: number;
}

export interface LinkedInUploadSession {
  videoUrn: string;
  uploadToken: string;
  instructions: LinkedInUploadInstruction[];
}

/** Pure payload builders, exported for tests. */
export function linkedInInitializeUploadBody(ownerUrn: string, fileSizeBytes: number) {
  return {
    initializeUploadRequest: {
      owner: ownerUrn,
      fileSizeBytes,
      uploadCaptions: false,
      uploadThumbnail: false,
    },
  };
}

export function linkedInFinalizeUploadBody(session: LinkedInUploadSession, uploadedPartIds: string[]) {
  return {
    finalizeUploadRequest: {
      video: session.videoUrn,
      uploadToken: session.uploadToken,
      uploadedPartIds,
    },
  };
}

export function linkedInCreatePostBody(input: {
  authorUrn: string; commentary: string; title: string; videoUrn: string;
}) {
  return {
    author: input.authorUrn,
    commentary: escapeLinkedInCommentary(input.commentary.slice(0, 3000)),
    visibility: "PUBLIC",
    distribution: {
      feedDistribution: "MAIN_FEED",
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    content: {
      media: { title: input.title.slice(0, 200) || "Video", id: input.videoUrn },
    },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };
}

export function buildLinkedInAuthorizationUrl(config: { clientId: string; redirectUri: string }, state: string): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    state,
    scope: LINKEDIN_SCOPES.join(" "),
  });
  return `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;
}

