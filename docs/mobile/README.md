# HospiBazaar Mobile Development

Hospital and Supplier will be separate React Native apps using the existing Express API and MySQL database. This folder contains the delivery backlog. It does not contain mobile builds or evidence of completed app testing.

## Start here

Use the private Notion **Mobile Tickets** database as the working record. Find **HB-ARC-01** first. The local reader is a snapshot with copyable instructions. Do not import it over existing work. Keep the current Notion status, links and review history.

**Hospital** covers five staff roles, facility evidence, purchasing and after-sales work. **Supplier** covers four roles, verification, catalogue, offers, fulfillment and settlement reporting. Keep all administration on the web. No individual buyer, new push service, automated financial retry, mobile EMI option or production release.

### How to read a ticket

Each feature in **Mobile Specs** has four independently reviewed child tickets. D is a Stitch design, U is fixture-backed UI, I is server integration and T is acceptance. The parent ID stays the same across stages. D is also the design lookup key. Add the actual Stitch link to its evidence when the frame exists. The [existing web designs](https://stitch.google.com/projects/11322645340246779744) are reference material. Create mobile frames separately.

Use **Queue** in ascending order. **Track** separates Hospital, Supplier, Architecture, Shared, Backend, Stitch, Quality, Bugs and Release. **Stage** distinguishes implementation from design and testing. **Needs** lists IDs. The preceding ticket enforces the agreed one-at-a-time sequence. A feature is complete only when all four children pass. Count Done tickets divided by all execution tickets for queue progress. Do not include specs, phase briefs or reference pages in the denominator.

### Master prompt for Antigravity

> Work on HospiBazaar Mobile Development. Open Mobile Tickets and read the lowest Queue number marked Ready. Confirm all Needs are Done and nobody else is working on it. If there is no eligible ticket, stop and report the blocking IDs. Claim just that ID as In Progress and reread its status. Read its parent in Mobile Specs, the matching design evidence and the entire Antigravity field. If you cannot read the records, use the single ticket supplied by the operator and report status in your reply. Follow the repository instructions. For code work check git status, preserve existing edits and create the indicated task branch from current dev. Do not implement future tickets, edit secrets, deploy, publish, auto-retry money operations or access live data. Use synthetic records. Run the ticket checks. Report changed files, test commands, expected and observed results, commit or frame links, screenshots, gaps and blocker IDs. If anything required cannot be checked, set Blocked. Otherwise record Development Complete, then Codex Review and stop. Never approve your own work, merge, or claim Done.

The [Notion MCP setup guide](https://developers.notion.com/guides/mcp/get-started-with-mcp) describes Antigravity authorization. Connect only the intended workspace. Confirm read access to the tracker before enabling status edits. Never paste tokens into tickets. An alternative is to copy one full Antigravity prompt and its linked design evidence manually.

### Independent review

Codex compares the actual diff or design with web behavior, scope, server contracts, permissions and the matching acceptance cases. Record Testing and repeat the checks using fresh fixtures. Distinguish mock, device, provider and staging results. For a failure, record Changes Required with a reproducible case. For a regression, mark Reopened. Create a linked defect using HB-BUG-02 or the next unused ID. HB-BUG-01 is the workflow check. No product defects are assumed at setup.

Record Verified after independent evidence. For code work merge the reviewed task branch into dev after the relevant regression checks and verify the resulting commit. For documentation or design, verify the delivered artifact and its link. Then mark Done and set only the next unblocked ticket Ready. If an earlier dependency reopens, pause the queue and check downstream evidence again. This is a supervised workflow. Creating pages does not launch an agent or schedule jobs.

### Delivery decisions

1. Confirm feature and field parity against current web dev before design. Use earlier commit 1ff8f7b as the baseline.
2. Design in Stitch with Poppins and the official orange and charcoal identity. Audit screen states before building the apps.
3. Use one private mobile repository, two independently installable applications and reusable typed packages. Prove native payment, file and link support on Android and iOS early.
4. Keep pricing, GST, order actions, verification, payout and refund decisions on the existing server. Use additive compatibility changes only. Agree account-removal and retention handling before implementation.
5. Test against isolated MySQL 8 and local doubles. Run heavy tests only locally. Use light synthetic Railway staging checks and Razorpay Test Mode. No pilot until both apps pass full parity. No production deployment without separate approval.

### Evidence to record

- Ticket and parent, actor role, synthetic organization, branch and commit or design URL.
- Expected and observed behavior, test commands, device and OS, screen size, date and environment.
- Links to redacted screenshots, CI results and independent reviewer notes. Never store secrets, raw financial identifiers, private uploads or real user details.
- Blocked reason, linked defects, recovery and rollback instructions where applicable. Leave names and dates blank until agreed.

### Rebuilding the handoff

From the web repository root use Python 3.10 or later with no additional packages.

```
python -B docs/mobile/build.py --check
python -B docs/mobile/build.py --output ../HospiBazaar-Mobile-Planning
```

Edit the pipe-separated source records in this folder when the plan changes. The builder validates the baseline against the checkout and generates a new Notion import ZIP, a local reader and a verification record outside the web project. CSV imports create new rows. Compare existing IDs before any recovery and never import an entire second copy.
