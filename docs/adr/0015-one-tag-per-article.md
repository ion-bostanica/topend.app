# 15. Each published article is a repository tag

Status: Accepted
Date: 2026-08-19

Why: The project is built in public; a reader of an article needs the code exactly as the article
describes it.

Decision: Each article ships with a tag on the commit it describes: `0.1.0` on beba3ad
(article 1, 2026-08-19) and `0.2.0` on 5f4f9a6 (article 2, 2026-08-20). Article drafts and their
assets live under `medium/` (README, "Each published article is tagged").

## Consequences

- Later refactors never break an article's code.
- Each article's scope is one tag apart from the previous one, which keeps steps small.
