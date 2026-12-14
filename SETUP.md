# N4u Style Hub – Online Setup (one time, about 30 minutes)

After this, you open one web address on your **PC, phone or tablet**, log in with your email and password, and everyone sees the same stock, bills and customers.
Only the people **you** add can get in.

You need: a Google account (use the shop owner's), and this folder (`n4u-cloud`).

---

## Step 1 – Create the Firebase project
1. Go to https://console.firebase.google.com and sign in with your Google account.
2. Click **Create a project** → name it `n4u-style-hub` → continue.
3. Turn **Google Analytics OFF** → **Create project**.

## Step 2 – Connect the app
1. In the project, click the **`</>` (Web)** icon → give it a nickname (`n4u-web`) → **Register app**. Do not tick "Hosting" here.
2. You will see a box named `firebaseConfig` with 4 values. Copy `apiKey`, `authDomain`, `projectId`, `appId`.
3. Open `public/index.html` in Notepad. Near the bottom find `PASTE_API_KEY`, `PASTE_AUTH_DOMAIN`, `PASTE_PROJECT_ID`, `PASTE_APP_ID` and replace each with your value (keep the quotes). Save.

> These values are **not passwords**. Your data is protected by the login and by `firestore.rules`.

## Step 3 – Turn on login and add your people
1. Left menu: **Build → Authentication → Get started**.
2. **Sign-in method** tab → **Email/Password** → turn **Enable** ON → Save.
3. **Users** tab → **Add user** → type the email and a **strong password** for yourself. Repeat for each staff member (one account per person, never share one login).
4. (If you see it) **Settings → User actions** → untick **Enable create (sign-up)** and save. This stops strangers from creating accounts.

## Step 4 – Create the database
1. Left menu: **Build → Firestore Database → Create database**.
2. Location: **asia-south1 (Mumbai)**.
3. Choose **Production mode** → Create.

## Step 5 – Say who is allowed
1. Open `firestore.rules` in Notepad.
2. Replace `owner@example.com` and `staff1@example.com` with the **exact emails** you added in Step 3 (small letters). Add more lines for more people.
3. Save. **Anyone whose email is not in this list gets nothing**, even if they somehow have the web address.

## Step 6 – Publish
Open PowerShell inside the `n4u-cloud` folder and run these one by one:

```powershell
npm install -g firebase-tools
firebase login
firebase use --add
firebase deploy --only hosting,firestore:rules
```
- `firebase login` opens a browser – sign in with the same Google account.
- `firebase use --add` → pick `n4u-style-hub` → give it any alias (e.g. `shop`).
- The Hosting deploy prints your web address, such as `https://n4u-style-hub.web.app`.

If it says there is no hosting site, run `firebase hosting:sites:create n4u-style-hub` and deploy again.

## Step 7 – Use it
- Open the address on the shop PC and log in.
- **Phone / tablet:** open the same address → browser menu → **Add to Home screen**. It then opens like an app.
- Move old data: in the old offline file go to Settings → **Download backup**, then here Settings → **Restore from backup**.

---

## Security checklist
- Strong, different password for every person. Don't write them on the counter.
- Staff left the shop? Remove their email from `firestore.rules`, run `firebase deploy --only firestore:rules`, and in Authentication → Users → ⋮ → **Disable account**.
- The app logs out by itself after **60 minutes** with no activity. Tap **Logout** on shared devices.
- Keep the address private. The page tells search engines not to list it.
- Extra lock (recommended): Google Cloud Console → APIs & Services → Credentials → your browser API key → **Restrict to websites** → add `https://YOUR-PROJECT.web.app/*`.
- Download a backup file from **Settings** every week.

## Good to know
- No internet = no billing. The app needs internet (it keeps nothing on the device, which is safer if a phone is lost).
- Free plan limits: about 50,000 reads/day and 20,000 writes/day. This is plenty for a small shop at first. After many thousands of bills, if you ever see a "quota" message, switch the project to the pay-as-you-go plan (usually a few rupees a month) or ask me to make the app load only recent bills.
- Two people can bill at the same time safely. Stock and bill numbers never clash.
## WhatsApp receipts from the shop phone

Install N4U Style Hub from the Chrome menu on Android. Open the billing URL, then use **Install** or **Add to Home screen**. The installed app uses the same Firebase sign-in and shop records. Billing still needs internet access.

Use the billing site in Chrome on the shop's Android phone, where WhatsApp Business is signed in as **+91 6302117572**. At checkout, enter the customer's mobile number and choose **Save Bill**, then tap **Share to WhatsApp**. You can also use that button after reopening a saved receipt from **Bills**. Check the recipient and tap **Send** in the app.

Add the group link in **Settings & Backup** to include it with each WhatsApp bill. From a computer, use **Copy link for shop phone**, then open that link in Chrome on the shop phone. It opens the bill in the signed-in billing app. Tap **Share to WhatsApp** on the phone to open the filled-in draft in WhatsApp Business.

Earned stamps use the built-in N4U shop logo. With loyalty enabled and the minimum set to 0, a bill with a positive total and a customer mobile number earns one stamp when saved.

Enter a returning customer's 10-digit number in **New Bill** to load their saved name and active stamps. Search **Customers** to look up the same number without opening checkout. Set **Stamp validity in days** under **Settings & Backup → Loyalty card** to set an expiry date for each newly earned stamp. Zero means no expiry. Existing stamps keep the terms they were issued with, and rewards use the earliest-expiring stamps first.

Open **Festival Reminders** to save new-stock details and Instagram Reel links for a festival. On the Home page, reminders are flagged seven days before the festival. The recent purchase window defaults to 90 days. Record confirmed permission under **Customers** after a customer agrees to offers and stock updates on WhatsApp. Open each eligible customer's draft on the shop phone and tap **Send** in WhatsApp Business.

On a phone that supports sharing files, **Share to WhatsApp** opens the system share menu when the receipt has a loyalty stamp. Choose WhatsApp Business and select the customer shown on the bill. Check the stamp image, receipt caption and group link before sending. If image sharing is unavailable, the same button opens the customer’s chat with the text bill and group link filled in.

## Optional Cloud API backend

The repository also contains a separate Cloudflare Worker for future automatic messaging. The current checkout opens the Android app. Sending from the Worker requires a frontend integration and Meta's Cloud API for **+91 6302117572** with the approved display name **N4U Style Hub Nandyala**. Firebase can stay on Spark.

1. In the `worker` directory, run `npm ci` and `npx wrangler login`. With a Workers Free account, run `npx wrangler d1 create n4u-whatsapp-sends`, replace the placeholder database ID in `wrangler.jsonc` with the returned ID, and run `npx wrangler d1 migrations apply n4u-whatsapp-sends --remote`. D1 stores send attempts to prevent duplicate receipts.
2. Deploy with `npx wrangler deploy` and add the following bindings with `npx wrangler secret put NAME`. Set `WHATSAPP_OWNER_UID` to the shop owner's Firebase Authentication UID, `WHATSAPP_PHONE_NUMBER_ID` to the Meta Phone Number ID for the shop number and `WHATSAPP_ACCESS_TOKEN` to a Meta token with WhatsApp messaging and phone-record read access. Enter values at the prompts and keep them out of the website and source files. The Worker rejects send requests until these bindings are present.
3. In WhatsApp Manager, create and submit the following English (`en`) templates with **positional** body parameters. Use the Utility category for the receipt-only template and Marketing for the version that includes the group invitation. Meta determines final template approval and category.

**`n4u_receipt`**

```text
*N4U Style Hub Nandyala*
WhatsApp: +91 6302117572
Bill #{{1}} · {{2}}
Items: {{3}}
Discount: {{4}}
GST: {{5}}
Total: {{6}} via {{7}}
Thank you for shopping with us.
```

**`n4u_receipt_with_group_invite`**

Use the same body and append this line:

```text
To join our WhatsApp group, use this invitation: {{8}}
```

If WhatsApp Manager requires a fixed ending after the last placeholder, add a sentence such as “Joining is optional.” Provide realistic sample values when submitting both templates.

4. An authorized frontend can call the Worker's `POST /send-bill` endpoint with a Firebase ID token and the saved sale ID. This endpoint is independent of the current Android receipt flow.

An accepted send confirms that Meta accepted the API request. It is separate from a delivery confirmation. If the app reports an unfinished send, verify the outcome with Meta before clearing the matching `bill_sends` row in D1. Clear it only after confirming the message was never sent.

