// Glass answers reuse the same citation transform. The chip look lives in
// markdown-renderer-glass; the HAST rewrite stays one implementation.
export {
  CITATION_TAG,
  rehypeCitationMarkers,
  type CitationRehypeOptions,
} from "./citation-rehype";
