// A tool is given one address and adds the rest itself, and tools do not agree on what the rest is: OpenAI's kind adds
// /chat/completions to an address that ends in /v1, Anthropic's adds /v1/messages to one that does not. Given the
// address meant for the other kind, a tool asks for /v1/v1/messages or for /messages, gets a 404 and says only that. Both
// can mean one thing here, so both are heard as it.
const CALL = /^(?:\/v1){0,2}(\/(?:chat\/completions|messages(?:\/count_tokens)?|responses|embeddings|rerank|audio\/speech|images\/generations|models))\/*$/;

/** The call a path means, written the one way the router knows it. Any other path stays as it came. */
export const apiPath = (path: string): string => {
  const call = CALL.exec(path)?.[1];
  return call ? `/v1${call}` : path;
};
