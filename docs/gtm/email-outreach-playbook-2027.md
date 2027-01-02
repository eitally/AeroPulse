# MeetReady Email Outreach Playbook (Spring 2027)

Ready-to-send outreach sequences for **GMass**, **Yet Another Mail Merge (YAMM)**, or direct Gmail sends. Every template uses canonical `MeetReady` casing, zero em-dashes, accurate pricing (`$0` athletes/parents, `$0` Founding Season Pilot, `$250/yr` HS/Club PO, `$1,200/yr` Collegiate PO, `$2,000/yr` District License), and privacy-safe links.

> **Deliverability Rule:** Send cold outreach from a dedicated founder inbox (e.g., `elliot@meetready.app` via Google Workspace), never from your transactional Resend auth sender (`auth@meetready.app`). Keep daily cold volume under 30 emails/day, personalize at least one line (`{{School}}`, `{{League}}`, or a recent meet result), and keep links to 1 or 2 per email.

---

## Sequence A: High School & CA CIF Head Track / XC Coaches (3 Touches)

**Goal:** Start a `$0` Founding Season Pilot on the live demo or schedule a 10-minute roster import.  
**Merge Fields:** `{{LastName}}`, `{{School}}`, `{{Section}}`, `{{League}}`

### A1 · Day 1 · Initial Note
**Subject:** `Watchless 0.01s timing + recap cards for {{School}} Track`
```text
Coach {{LastName}},

With {{Section}} ({{League}}) spring track ramping up, I wanted to share a tool I built specifically for high school Track, Field & XC coaches whose athletes mostly do not wear GPS watches.

MeetReady (https://meetready.app) puts practice and Saturday meets in one offline-ready app:
- Split-Screen practice cockpit: workout plan beside an offline 0.01s multi-runner stopwatch and live Jumps, Vault & Throws sheets (works in Airplane Mode)
- Auto-scaled Varsity / JV / Frosh pace pods, 4-up printable clipboards, and watchless Student Milestone Medals
- 3-Zone Athlete Dossiers + one-tap FERPA-safe 9:16 Team Meet Recap Cards (auto-filters photo opt-outs)
- Hy-Tek, Athletic.net, and FinishLynx sync so Sunday-night split re-entry disappears

Athletes and parents are $0 forever with zero ads, and I am offering {{School}} a free Founding Season Pilot this spring ($250/yr flat school PO afterward only if you love it).

Click through a live populated Coach demo with zero signup here: https://meetready.app/demo

Happy to load your roster CSV in 10 minutes before practice next week if you want to test it.

Best,
Elliot
Founder, MeetReady | https://meetready.app
```

### A2 · Day 5 · Short Bump (Same Thread)
**Subject:** `Re: Watchless 0.01s timing + recap cards for {{School}} Track`
```text
Coach {{LastName}},

Quick bump ahead of next week's practices. If you are hosting any dual meets or invitationals this spring, you can drop a FinishLynx heat sheet at https://meetready.app/meet/new (zero login) to give parents and visiting coaches live heats, lanes, and bleacher timing for free.

Let me know if you want a 10-minute setup for {{School}} before your first meet.

Best,
Elliot
```

### A3 · Day 11 · Breakup / Open Door (Same Thread)
**Subject:** `Re: Watchless 0.01s timing + recap cards for {{School}} Track`
```text
Coach {{LastName}},

I know preseason weeks fly by, so I will not crowd your inbox. If soggy clipboards, Sunday split entry, or parent "what heat is my kid in?" texts get annoying mid-season, the free Founding Season spot for {{School}} stays open here: https://meetready.app/demo

Wishing {{School}} a fast, healthy spring.

Best,
Elliot
```

---

## Sequence B: Athletic Directors & District IT / Procurement (3 Touches)

**Goal:** Pass vendor/NDPA review early and earn district-level approval or PO referral to the head track coach.  
**Merge Fields:** `{{FirstName}}`, `{{School}}`, `{{Section}}`

### B1 · Day 1 · Compliance-First Pitch
**Subject:** `CA SDPC NDPA & FERPA-safe Track/XC platform for {{School}} ($0 pilot, $250/yr PO)`
```text
Hi {{FirstName}},

Ahead of {{Section}} spring track season, I wanted to introduce MeetReady (https://meetready.app/ad), a Track, Field & Cross Country platform built specifically for public school districts and ASB budgets:

- Zero Ads & Zero Student Trackers: CA SDPC NDPA, AB-1584, SOPIPA, and HECVAT Lite ready, with zero ad pixels on student routes
- Youth Safeguarding Enforced in Code: COPPA <13 hard gate, verifiable U18 parent consent, SafeSport MAAPP automatic Parent/Guardian CC on minor messaging, U18 body-weight shielding, and Athletic Trainer RBAC isolation
- FERPA Photo-Release Controls: photoReleaseOptOut flags follow athletes into team albums and automatically omit opted-out students from 9:16 Team Meet Recap exports
- Simple District Pricing: $0 forever for students & parents, $0 Founding Season Pilot, then $250/yr flat per school (or $2,000/yr district-wide) on standard Net-30 PO

If you would like our countersigned IRS W-9 and CA SDPC NDPA packet for {{School}} files, or want me to share a 2-minute live walkthrough with your head track coach, just reply here.

Best,
Elliot
Golden Gate Strategies, LLC (d/b/a MeetReady) | procurement@meetready.app
```

### B2 · Day 6 · Paperwork Shortcut (Same Thread)
**Subject:** `Re: CA SDPC NDPA & FERPA-safe Track/XC platform for {{School}}`
```text
Hi {{FirstName}},

Sharing our self-serve procurement summary directly in case it saves your IT/business office time: https://meetready.app/procurement

Students and parents never pay and never see an ad, and we can approve your Track & XC staff on a $0 Founding Season Pilot before you commit to next year's $250/yr flat PO. Happy to copy your head track coach if helpful.

Best,
Elliot
```

### B3 · Day 14 · Budget Window Check
**Subject:** `Re: CA SDPC NDPA & FERPA-safe Track/XC platform for {{School}}`
```text
Hi {{FirstName}},

One last note before spring ASB budgets lock: if {{School}} or the district wants a quote on file for the 2027-28 fiscal year ($250/yr single school or $2,000/yr unlimited district schools), just reply "quote" and I will send a signed PDF from procurement@meetready.app.

Best,
Elliot
```

---

## Sequence C: Club, Youth & Collegiate Track / XC Coaches (2 Touches)

**Goal:** Onboard NCAA/NAIA/JUCO and USATF club programs (`$1,200/yr` flat Collegiate PO; `$250/yr` Club PO).  
**Merge Fields:** `{{LastName}}`, `{{School}}`, `{{Conference}}`

### C1 · Day 1 · Whole-Staff + TFRRS Pitch
**Subject:** `Split-screen timing + TFRRS/Athletic.net dossiers for {{School}}`
```text
Coach {{LastName}},

Most endurance software only serves distance runners with GPS watches. MeetReady unifies an entire Track & Field / XC staff (sprints, hurdles, jumps, vault, throws, distance, and multis) inside one platform:

- 52/48 Split-Screen desktop practice cockpit + offline 0.01s multi-runner stopwatch & field flight sheets
- 3-Zone Athlete Dossiers combining seed marks, official TFRRS / Athletic.net PRs, readiness, and assistant-coach notes
- Branded 9:16 Team Meet Recap & PR Cards ready for Instagram Stories right after the meet
- Delegated volunteer timing passes (6-digit code, zero PII exposure)

For {{School}}, the first season is $0 (then $1,200/yr flat for combined Men's & Women's rosters, or $250/yr for clubs). Interactive Coach demo: https://meetready.app/demo

Open to a 10-minute look ahead of your next home meet?

Best,
Elliot
Founder, MeetReady | https://meetready.app
```

### C2 · Day 6 · Follow-Up
**Subject:** `Re: Split-screen timing + TFRRS/Athletic.net dossiers for {{School}}`
```text
Coach {{LastName}},

Quick follow-up in case your assistant staff wants to test the offline multi-runner stopwatch or FinishLynx .evt Meet Companion for an upcoming home meet (zero login at https://meetready.app/meet/new). Let me know if you want a free Founding Season setup.

Best,
Elliot
```

---

## Sequence D: Opposing Coaches After a Saturday Invitational (2 Touches)

**Goal:** Convert warm opposing coaches who saw your founding team's Meet Companion or 4-up clipboard at a Saturday meet.  
**Merge Fields:** `{{LastName}}`, `{{School}}`, `{{MeetName}}`, `{{HostSchool}}`

### D1 · Sunday / Monday Post-Meet
**Subject:** `Great seeing {{School}} at {{MeetName}}`
```text
Coach {{LastName}},

Great seeing {{School}} compete at {{MeetName}} on Saturday.

If you spotted {{HostSchool}} using MeetReady for splits, 4-up pace-pod clipboards, or the live Meet Companion heat sheet, that is our team platform built for watchless HS Track & XC programs.

Highlights that save hours every week:
- Offline 0.01s multi-runner timing + live Jumps, Vault & Throws sheets
- Auto-scaled Varsity / JV / Frosh pace pods
- FERPA-safe 9:16 Team Meet Recap Cards in {{School}}'s colors
- Zero-login Meet Companion for parents & visiting teams

Students & parents are $0 forever with zero ads, and I am offering local coaches a free Founding Season Pilot this spring. Live demo (no signup): https://meetready.app/demo

Happy to set up {{School}} in 10 minutes before your next meet.

Best,
Elliot
```

### D2 · Friday Pre-Next-Meet Bump
**Subject:** `Re: Great seeing {{School}} at {{MeetName}}`
```text
Coach {{LastName}},

Sharing our zero-login FinishLynx heat sheet tool before this weekend's meet in case your parents want live heats, lanes, and a bleacher stopwatch: https://meetready.app/meet/new

Good luck to {{School}} this weekend!

Best,
Elliot
```

---

## Sequence E: Run Club Captains, Strava Club Leaders & Running Creators (2 Touches)

**Goal:** Drive free Individual Athlete signups + organic Share Studio 9:16 PR card loops (`@meetready.app`).  
**Merge Fields:** `{{FirstName}}`, `{{ClubName}}`, `{{City}}`

### E1 · Day 1 · Free Club & Runner Experience
**Subject:** `Free Smashrun/CityStrides/Intervals upgrade for {{ClubName}}`
```text
Hi {{FirstName}},

Big fan of what you are building with {{ClubName}} in {{City}}.

I built a completely free, zero-ad endurance app called MeetReady (https://meetready.app) that combines the fun parts runners actually check every week with serious training analytics:

- Fitness & Freshness (CTL / ATL / Form) + 7-day Bone & Tendon Impact Guardrails
- 112 Craft & PR Badges across 5 watchmaking-grade metallic tiers (with unlock fireworks + Signature 4 Trophy Case)
- Interactive Hometown Street Explorer + 52-week consistency mosaic
- Private Training Pods (4 to 20 friends) + shareable auto-scaled workout recipes (example: https://meetready.app/w/mona-fartlek)
- 9:16 Share Studio PR & Badge cards ready for Instagram Stories (@meetready.app) + public /athlete/you profiles

Always $0 for individual athletes, zero paywalls, syncs with Strava, Garmin, Wahoo, Polar, and COROS. Try the interactive sample with zero signup: https://meetready.app/?demo=1&sample=independent

Would love to set up a free Private Pod for {{ClubName}} captains if you want to try it on your next workout.

Best,
Elliot
Founder, MeetReady | https://meetready.app | IG: @meetready.app
```

### E2 · Day 6 · Workout Recipe Hook
**Subject:** `Re: Free Smashrun/CityStrides/Intervals upgrade for {{ClubName}}`
```text
Hi {{FirstName}},

Quick follow-up. Here is our interactive Mona Fartlek recipe link: https://meetready.app/w/mona-fartlek · drop it in your club chat and every runner can dial in their own auto-scaled pace splits in 5 seconds (zero signup).

Always happy to spin up custom links for {{ClubName}}'s favorite track sessions.

Best,
Elliot
```

---

## Sequence F: Founding Coach Onboarding & Week-2 Check-In (2 Touches)

**Merge Fields:** `{{FirstName}}`, `{{School}}`, `{{JoinUrl}}`

### F1 · Same-Day Welcome
**Subject:** `Welcome to MeetReady! Your {{School}} setup checklist (10 min)`
```text
Coach {{FirstName}},

Welcome aboard as a Spring 2027 Founding Program. Your {{School}} workspace is live and free for the entire season.

Three fast steps before tomorrow's practice:
1. Paste or upload your roster CSV inside Team -> Roster (email auto-matching lets athletes & parents sign in with zero join codes)
2. Assign athletes to Varsity / JV / Frosh pace pods so Practice Cockpit auto-scales splits
3. Add {{School}}'s first meet inside Meets so families get live RSVPs, bus times, and your branded 9:16 Meet Recap Card

Quick invite link if you want to paste it in a team note: {{JoinUrl}}

If you hit any friction on the track, reply directly to this email and I will fix it quickly.

Best,
Elliot
```

### F2 · Day-10 Activation Check-In
**Subject:** `Quick check: how did practice timing feel this week?`
```text
Coach {{FirstName}},

Checking in after your first week with {{School}} on MeetReady.

Two quick questions:
1. Did anything feel slow or clunky on your phone out on the track?
2. Want me to import your next meet's FinishLynx heat sheet or set up a delegated 6-digit pass for an assistant or parent timer?

Appreciate your feedback as a Founding Coach · it directly shapes what we ship next.

Best,
Elliot
```

---

## Sequence G: Spring-to-Fall XC Renewal & League Peer Referral (2 Touches)

**Merge Fields:** `{{FirstName}}`, `{{School}}`, `{{League}}`

### G1 · End-of-Spring PO & Fall XC Ask
**Subject:** `Locking in {{School}} for Fall XC + 2027-28 ($250/yr flat PO)`
```text
Coach {{FirstName}},

What a season for {{School}}. Thank you for helping shape MeetReady as a Spring 2027 Founding Program.

Before spring ASB budgets close, we are locking in 2027-28 institutional renewals at the flat $250/yr school rate (unlimited Track & XC athletes, zero ads, $0 for students & parents). All of your Spring PRs, rosters, and 3-Zone Dossiers carry cleanly into Fall XC mode.

Want me to send a ready-to-submit quote PDF to your AD from procurement@meetready.app? Just reply with their email.

Best,
Elliot
```

### G2 · Warm Peer Referral Ask
**Subject:** `Quick favor for {{League}}?`
```text
Coach {{FirstName}},

One quick favor: is there one other coach in {{League}} who would love watchless 0.01s timing, FERPA-safe meet recap cards, and zero-drama parent messaging?

If you forward this note or intro us over email, I will give them a free Founding Season Pilot too. Thanks again for being part of MeetReady.

Best,
Elliot
```
