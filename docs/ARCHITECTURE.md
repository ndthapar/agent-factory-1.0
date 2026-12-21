# Architecture

A technical lead translates a goal into tasks and acceptance checks. The Classification Model ranks only eligible context and routes. Its suggestions cannot authorize work.

```mermaid
flowchart TD
  Goal[Scoped goal] --> Plan[Planning and acceptance checks]
  Plan --> Advice[Classification Model]
  Advice --> Policy[Validate scope and route]
  Policy --> Control[Cloudflare controller]
  Control --> Jobs[(D1 ownership and attempts)]
  Control --> Writer[OpenAI API writer]
  Writer --> Checks[Isolated build and fixed tests]
  Checks --> Review[Independent review]
  Review --> Gate[Owner acceptance and release permission]
  Gate --> Delivery[Authorized delivery]
  Control --> Evidence[(R2 evidence)]
  Checks --> Evidence
  Review --> Evidence
  Evidence --> Lessons[Evaluate lessons and audit procedures]
  Lessons --> Advice
  Review -->|Changes needed| Retry[Enforce retry budget]
  Retry --> Control
```

This diagram describes the target. The existing controller handles prepared model calls. The local coding runner remains separate. A model response, a completed workflow or a passing prototype alone cannot establish reviewed delivery.

Resolve private identifiers through Cloudflare Secrets Store on the trusted server. Only the allowed source and checks cross into the build environment. Keep customer data, private job evidence, account configuration and raw transcripts out of this repository.
