# City Club Linen

A separate app (not part of maintenance) that tracks the linen each housekeeper takes out and brings back every day.

## How a day works

1. **Morning – Issue linen.** Laundry staff tap **+ Issue linen**, choose the housekeeper and building, **take a photo of her slip**, and enter two counts per linen type: what her slip asks for and what is handed over. Any difference is shown straight away and flagged for the manager (with the note why, e.g. not enough stock). "No slip today" is allowed but flagged too. The app gives the sheet a reference (e.g. ALB-001).
2. **Two slips.** Each issue is marked as the **checkout slip** (due at the office by 11:30) or the **stay-over slip** (linen from 15:30). A checkout slip after 11:30 is marked **late** on the sheet, on Daily sheets and in the Month report (per housekeeper and building). The stay-over slip goes on the same sheet with **Add more linen**. Both times can be changed in Settings.
3. **During the day.** If she needs more, open her sheet → **Add more linen**. Missing or damaged linen is reported per apartment → **Report missing**.
3. **Afternoon – Record return.** Photograph her slip (with the returned part filled in), enter what her slip says she returned, and count the dirty and unused clean linen yourself. Any difference is flagged at once. Shortages she lists go in **Report missing**, per apartment.
4. The app works out **Unexplained = issued − dirty back − clean back − reported missing**.
5. **A manager** accepts or rejects each missing report and **approves** the sheet.

Nothing is ever deleted. A mistake is fixed by a manager with **Correction** (e.g. −2 pillowcases) plus a reason, and every step is listed under **History**.

## Reconciliation (checkouts by 11:30, turndowns by 17:00)

- **Counting is compulsory.** When issuing, the photo of her slip is taken *and* the issuer types her own count of what she hands over (there is no "same as slip" button any more). When receiving, the photo of the return slip is taken *and* the receiver types her own count of dirty and clean linen.
- **Her name is on every slip photo.** The app prints her name, building, which slip it is and the date and time along the bottom of the photo, so a photo seen on its own still shows who it belongs to. Choose the housekeeper before taking the photo (the app asks if you forget). Her name also shows on each slip thumbnail and in the photo view.
- **Every return is a checkout return or a turndown return.** The receiver ticks which one (on her phone the housekeeper ticks it), and enters the time she brought it in (it can be set earlier if counting happens later; a phone slip counts from the time it was sent). Checkout linen after 11:30 or turndown linen after 17:00 is marked **late**.
- **Less back than went out → a reason.** The day runs: linen issued in the morning (checkouts and turndowns), checkout linen back by 11:30, turndown linen back from 15:30 until the end of the day (17:00). While the receiver types her count, the app shows what will still be out after this return (checkout return: against the checkout slips; turndown return: against everything issued that day, less linen reported missing). If anything is still out, she must choose a reason before saving: more coming later today, missing in room (reported per apartment), damaged or stained and kept back, guest still in the room, returned at another building, issued too many by mistake, or other (with a note). The reason shows on the sheet and next to her name on the Reconcile screen.
- **Checkout status** = linen on her checkout slips − checkout linen back by 11:30.
- **Turndown status** = linen on her stay-over slips + checkout linen still out − turndown linen back by 17:00 − linen she reported missing.
- **Linen still out** (top of Daily sheets and Reconcile): every housekeeper who has not returned all her linen (issued − returned − reported missing), her buildings added together, what she still has and the last reason given. Red: overdue (after the turndown time) or never returned from an earlier day (last 7 days, until the sheet is approved); amber: checkout linen overdue after 11:30; grey: out, not due yet. Tap a name to open her sheet.
- Both are shown on each sheet, as badges on Daily sheets, and on the **Reconcile** screen (per day, per building filter, print/PDF), which lists who has linen not back.
- A housekeeper who works in **more than one building** that day is listed separately, with her buildings added together, so linen moved between buildings is not shown as a loss.
- The times are in **Settings → Slip times** (checkout due by, turndown linen back by).

## Online slips (housekeepers' phones)

- A manager creates a phone login for each housekeeper in **Settings → Housekeepers** ("Create phone login", or "Create logins for everyone", then "Print starting PINs"). She chooses her own PIN after the first login.
- The housekeeper opens the app on her phone, picks her building and sends a **Checkout slip**, **Stay-over slip** or **Return linen** (with shortages per apartment). The time is recorded, so late checkout slips are marked automatically.
- The laundry sees **Slips waiting** at the top of Daily sheets (it refreshes every minute), taps **Hand over** and enters only what is handed over — or **Count it** for returns. Differences from her slip are flagged as before.
- The housekeeper sees on her phone what was handed over and counted, and the status of her shortages. She cannot see anyone else's sheets.
- Paper slips with a photo still work ("Issue linen from a paper slip") for anyone without a phone.

## Screens

- **Daily sheets** – every housekeeper's sheet for a day, with totals and who still has linen out.
- **Month report** – issued, returned, missing, unexplained and lost value (in rand) by building, by housekeeper and by linen type. Print or save as PDF.
- **Settings** (managers) – linen types and replacement cost, the housekeeper list, and staff PIN resets.

## Who logs in

Same PIN system as the maintenance app, but with its **own list**: the `STAFF_PINS` setting on this Netlify site.

```
Name,Role,PIN
John,manager,1234
Thembi,laundry,5678
```

**Adding people later:** a manager adds managers and laundry staff in the app under **Settings → Staff logins → Add a manager or laundry person**. The app shows a starting PIN, nobody else is logged out and no deploy is needed. People added this way can be removed there too, and are logged out at once. `STAFF_PINS` stays as the first list.

Roles: `manager` (approves, corrects, settings) and `laundry` (issues and receives linen, machines). Housekeepers don't log in – they are kept as a list in Settings.
A new housekeeper on the day can be added straight from **Issue linen** → "+ New housekeeper" (laundry staff or managers); Settings shows who added her.
After their first login, everyone chooses their own PIN. After changing `STAFF_PINS` in Netlify, the app must be deployed again before the new list works. Until `STAFF_PINS` is set the app runs in test mode with PINs 1111 (manager) and 2222 (laundry).

## Laundry production (Machines and Shift report)

- **Machines** shows every washer, dryer and the drying lines: free, running (with when it should be ready), or overdue (red).
- To start a load: tap the machine → how many of each item (no photo needed). The app shows how full the load is against the full-load sizes; more than a full load needs a note. Dryers have a tick box for "finishing" towels and covers that came off the lines.
- **Only loading is tapped.** Emptying is worked out by the app:
  - Loading a **dryer** (or hanging a batch on the lines) asks **where it comes from**: the washer that finished longest ago is already chosen, and its contents are filled in (at most one full dryer load). That washer counts as **emptied at that moment** — so "waiting to be emptied" shows how long wet linen sat in the washer.
  - A wash that does not fit in one dryer: load the rest in another dryer and choose "*rest of the load*" (offered for 30 minutes).
  - A **dryer is done when its cycle ends** — no tap needed. Loading a washer or dryer again also closes its last load. A washer can't be loaded again before its cycle is over.
  - "Emptied only" on a finished washer is there for the odd time linen goes somewhere else (e.g. back to soak).
- **Shift report**: per shift (Morning 07–15, Afternoon 15–23, Night 23–07): wash loads, pieces washed/dried/hung, per machine loads vs possible in 8 hours, how full the loads were and hours busy, per person, and every load with its photos. A manager can cancel a wrong load with a reason (it stays listed).
- **Drying lines**: each batch shows when it has hung long enough (3 hours by default), then goes to a dryer to finish (tick "finishing", 20 minutes).
- **Ironing**: roller ironer (20 covers, 25 sheets or 60 pillowcases an hour) and hand irons as backup. Start a batch, tap Finished; the shift report shows pieces per hour and pace against the normal rate.
- **Keeping the machines going** (to see the speed of washing and drying, and who is not working):
  - Each washer and dryer gets **10 minutes** (Settings) to be emptied and loaded again. A **washer standing empty** longer than that turns amber, and red after three times as long; a **finished load not taken out** turns red. A red banner at the top of Machines says which machines are standing and how much washer time is being lost.
  - **Wet linen waiting**: when a wash has finished and a dryer is free, the free dryers turn amber ("move it here"). Dryers are not flagged just for being empty, because they wait for the washers.
  - A broken machine is marked **Out of order** (with what is wrong) and is then not counted as standing; tap **Back in use** when it is fixed.
  - **Shift report**: machine time lost this shift; per machine *Standing empty* (washers) and *Waiting to be emptied*; and **By person**: loads put in and taken out, pieces washed and dried, first and last time she recorded something, and the **longest stretch with nothing recorded** (orange over 1 hour, red over 1½ hours; "nothing since …" while the shift is running).
- Machines, cycle times, full-load sizes, time on the line, finishing time and ironing rates are set under **Settings → Laundry machines**.

## Rooms today (from Beds24)

**Rooms today** (managers and laundry) pulls the bookings from Beds24 and lists, per building:

- **Checkouts** – full clean and linen (marked if a new guest arrives the same day).
- **Stay-over – linen change** – 4-night stays after 2 nights; 5 nights or more after every 3 nights (night 3, 6, 9 …); never on a Sunday, done on the Saturday before. Stays of 3 nights or fewer get no change.
- **Stay-over – light clean** – every other occupied room.
- **Empty – check the room** – rooms with nobody in them (marked if a guest arrives today).
- **Blocked in Beds24** – rooms blocked out in Beds24.

**Cut-off 12:00.** Tomorrow's list is fixed at 12:00 today (a scheduled job, or the first time someone opens it after 12:00). Before that it is marked "Not fixed yet" and simply follows Beds24. After the cut-off the list keeps following Beds24, but nothing fixed is lost: a late booking or a changed stay is added as **New after 12:00**, and a job that no longer applies (cancelled, extended, moved) is struck through as **Not needed any more**. An extended stay's checkout therefore turns into a light clean or linen change, depending on the length of the new stay.

**Cleaned → inspected.** A room is complete only when a supervisor has inspected it. The housekeeper opens **My rooms to clean today** on her phone (for the building she chose) and taps **Cleaned** when a room is finished — she sees no guest names, only "Guest arriving" on rooms that must be ready by check-in. The supervisor (role `manager`/`supervisor` in STAFF_PINS) sees the room as **waiting for inspection** and taps **Pass**, or **Redo** with a note: the room goes back on the housekeeper's list with the note in red. Times and names are kept for each step; the last step can be undone. Today's list refreshes every 2 minutes. Rooms where a guest arrives today that are not yet inspected are listed at the top and turn red from check-in time (15:00). Yesterday's list stays available, and today's screen warns if rooms from yesterday were never finished.

**Report** – per building: rooms, inspected, cleaned but not inspected, not completed, redos, last inspection, arrival rooms finished after 15:00; the rooms not completed (and how far they got); every room inspected in time order with who cleaned and who inspected; and every room sent back to redo with the reason. Print or save as PDF.

Cut-off and check-in times are set at the top of the jobs part of `lib/rooms.mjs` (`CUTOFF`, `CHECK_IN`). Needs the `BEDS24_TOKEN` setting on this Netlify site: a read-only long life token from Beds24 (Settings → Marketplace → API). Beds24 properties are matched to buildings by name (e.g. "Wex 1 Apartments" → Wex). The token expires; make a new one in Beds24 and replace the value in Netlify.

## Daily stock take (Stock take)

Every day the linen in the laundry is counted in four areas, each under its own headings:

1. **Laundry** – dirty, clean, washing, drying
2. **Ironing** – waiting to iron, being ironed, ironed but not yet sent to the store room
3. **Store room / issue room** – on the shelves
4. **Dirty return area** – dirty, rejected, soaking, stain removal

Each area can be counted by a different person (the app keeps who and when). When all four are counted, tap **Finish stock take**. A manager can reopen a finished count with a reason.

**New stock** (new linen, back from repair …) and **write-offs** (stolen, rejected beyond use, worn out, sent for rags) are recorded on the same screen, with a reason and note; a manager can cancel a wrong one with a reason.

The app then compares the count with the last one:

**Expected = last count + new stock − written off − issued to housekeepers + returned by housekeepers** (issued and returned come from the daily sheets, because the count is only the linen over and above what is in the rooms).
The count is normally done before linen is issued. If some is issued early, while the count is still going on, it is still right: issued linen is timed against the store room's count, dirty linen returned against the dirty return area's count, and unused clean linen returned against the store room's count. Linen issued after the store room was counted falls into the next day's comparison. Counting normally starts at 07:00 and issuing at 09:30. If someone opens **Issue linen** or **Hand over** before today's store room has been counted, the app shows a red warning ("Store room not counted yet"); it does not stop the issue.
**Difference = counted − expected**, per linen type, with the value at replacement cost. The last 31 days are listed under the screen.

The first stock take is the opening stock. Linen on the beds and in the rooms is not part of this count.

## Phones

On a phone the bottom bar shows Daily sheets, Machines, Issue linen, Stock take and **More** (Reconcile, Rooms today, Shift report, Month report). Managers on a computer see every tab along the top.

## Later

Total stock counts including linen in the rooms.

## Running it locally

`npm install` then `npm run dev` and open http://localhost:8888.
