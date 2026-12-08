# AI evaluation

Repository chat and generators use retrieved repository context with file/line citations, untrusted-content boundaries, and a deterministic fallback when no OpenAI key is configured. Before production use, evaluate citation precision, unsupported-claim rate, retrieval recall, prompt-injection resistance, latency, and cost against a versioned repository-question dataset. Generated content requires human review.
