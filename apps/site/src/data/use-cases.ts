import {
  AirplaneTakeOff01Icon,
  AirportIcon,
  Calendar03Icon,
  Cancel01Icon,
  Car01Icon,
  DeliveryReturn01Icon,
  FileValidationIcon,
  Hotel01Icon,
  Invoice03Icon,
  Luggage01Icon,
  MoneyReceive01Icon,
  RepeatOffIcon,
  Search01Icon,
  ShieldUserIcon,
  ShoppingBag02Icon,
  TicketStarIcon,
} from "@hugeicons/core-free-icons";
import type { IconData } from "@/components/icon";

export type Channel = "email" | "form" | "post" | "complaint";

export type UseCase = {
  slug: string;
  category: CategoryId;
  icon: IconData;
  /** Short name for cards and menus. */
  name: string;
  /** One line for cards. */
  blurb: string;
  /** <title> and meta description. */
  title: string;
  description: string;
  h1: string;
  sub: string;
  /** The little case shown in the hero. */
  card: { you: string; channel: Channel; to: string; draft: string; result: string };
  /** Typical figures, labelled as such on the page. */
  save: { value: string; label: string }[];
  steps: { title: string; body: string }[];
  faqs: { q: string; a: string }[];
};

export type CategoryId = "money" | "travel" | "save" | "resolve" | "everyday";

export const CATEGORIES: { id: CategoryId; name: string; line: string }[] = [
  { id: "money", name: "Get money back", line: "Refunds, compensation and claims you're owed." },
  { id: "travel", name: "Travel problems", line: "Flights, bags, hotels and rentals that went wrong." },
  { id: "save", name: "Save money", line: "Cancel, unsubscribe and pay less on bills." },
  { id: "resolve", name: "Resolve disputes", line: "Wrong charges, bad sellers and unfair fines." },
  { id: "everyday", name: "Everyday errands", line: "Complaints, questions and bookings, done for you." },
];

const TIME = (h: string) => ({ value: h, label: "on hold, in chats and writing emails, that you skip" });
const FREE = { value: "₹0", label: "for Reco in early access, with a free AI key or OpenCode" };

export const USE_CASES: UseCase[] = [
  // Get money back
  {
    slug: "refund-recovery",
    category: "money",
    icon: MoneyReceive01Icon,
    name: "Refunds and claim recovery",
    blurb: "Stuck refunds, failed payments and returns that never paid out.",
    title: "Get a stuck refund back, without the follow-ups",
    description:
      "Refund stuck 'in process'? Reco writes to the brand, follows up and escalates until the money is back in your account. You approve every message.",
    h1: "Your refund, back where it belongs",
    sub: "Returned the order, cancelled the booking, still waiting? Reco chases it until the money lands.",
    card: {
      you: "Returned my shoes 3 weeks ago, refund still says processing.",
      channel: "email",
      to: "Myntra support",
      draft: "Return picked up on 2 Nov. Please credit ₹3,499 to the original payment method within 7 days.",
      result: "Refund of ₹3,499 credited",
    },
    save: [{ value: "₹2,000–₹25,000", label: "a typical stuck refund on an order or booking" }, TIME("4 hrs"), FREE],
    steps: [
      { title: "Share the order", body: "Paste the order ID or forward the confirmation email." },
      { title: "Approve the email", body: "Reco writes to support with the dates, amounts and rules that apply." },
      { title: "It follows up", body: "No reply? It nudges, then escalates to the grievance officer." },
    ],
    faqs: [
      {
        q: "How long should a refund take in India?",
        a: "Most brands promise 5 to 7 working days after a return is picked up. For failed UPI or card payments, RBI's rules require the bank to reverse the money within set timelines and pay you ₹100 a day for delays beyond them.",
      },
      {
        q: "What if the brand keeps saying it's processing?",
        a: "Reco asks for a written timeline, follows up when it passes, and escalates to the company's grievance officer, who must acknowledge you within 48 hours under the E-Commerce Rules.",
      },
      { q: "Does Reco ever see my bank details?", a: "No. It works from your order details and emails. It never asks for card or bank numbers." },
      {
        q: "What if nothing works?",
        a: "Reco prepares a complaint for the National Consumer Helpline with your timeline and evidence, ready for you to submit.",
      },
    ],
  },
  {
    slug: "compensation",
    category: "money",
    icon: DeliveryReturn01Icon,
    name: "Compensation claims",
    blurb: "Late deliveries, missed visits and service that fell short.",
    title: "Claim compensation for poor service",
    description:
      "Delivery days late, technician never came, product arrived damaged? Reco asks for compensation in writing and keeps pushing until the brand makes it right.",
    h1: "When service falls short, ask for what's fair",
    sub: "Late, damaged, missed or wrong. Reco asks for a replacement, a refund or a goodwill credit, and follows through.",
    card: {
      you: "The fridge came with a dented door and the installer never showed up.",
      channel: "email",
      to: "Croma customer care",
      draft: "Delivered on 12 Nov with a dented door; installation missed twice. Requesting a replacement unit and installation within 5 days.",
      result: "Replacement and ₹1,000 voucher offered",
    },
    save: [{ value: "₹500–₹5,000", label: "typical goodwill credit or partial refund" }, TIME("3 hrs"), FREE],
    steps: [
      { title: "Tell it what happened", body: "A line or two, plus photos if you have them." },
      { title: "Approve the claim", body: "Reco asks for a specific remedy with a deadline, in writing." },
      { title: "It holds them to it", body: "It tracks the promise and follows up if it slips." },
    ],
    faqs: [
      {
        q: "Am I actually entitled to compensation?",
        a: "Under the Consumer Protection Act, 2019, deficient service is grounds for a remedy. Many brands also offer goodwill credits when asked clearly and in writing.",
      },
      { q: "Can Reco attach my photos?", a: "Yes. Add photos or documents to the case and Reco includes them with the email or form." },
      { q: "Will it accept the first offer?", a: "Only if you say so. Reco shows you every offer and asks before replying." },
      {
        q: "Does it work for local shops?",
        a: "If the shop has an email address or a contact form, yes. Reco can also draft a formal complaint if they don't respond.",
      },
    ],
  },
  {
    slug: "insurance-claims",
    category: "money",
    icon: ShieldUserIcon,
    name: "Insurance claims",
    blurb: "Delayed, short-paid or rejected health, motor and device claims.",
    title: "Follow up on a delayed or rejected insurance claim",
    description:
      "Health, motor or device insurance claim delayed or short-paid? Reco follows up with the insurer and prepares an escalation to IRDAI if needed.",
    h1: "Insurance claims, followed up properly",
    sub: "Delayed, short-paid or rejected? Reco asks for reasons in writing and escalates when it should.",
    card: {
      you: "My phone screen claim was rejected with no reason.",
      channel: "email",
      to: "Insurer grievance cell",
      draft: "Claim CLM-48211 was rejected without a stated reason. Please share the specific clause relied on, or reprocess the claim.",
      result: "Claim reopened and approved",
    },
    save: [{ value: "₹5,000–₹50,000", label: "a typical device, motor or partial health claim" }, TIME("6 hrs"), FREE],
    steps: [
      { title: "Add the policy and claim", body: "Policy number, claim ID and the insurer's last message." },
      { title: "Approve the follow-up", body: "Reco asks for the clause and documents behind any decision." },
      { title: "Escalate if needed", body: "It prepares a Bima Bharosa grievance or an Ombudsman complaint." },
    ],
    faqs: [
      { q: "Can Reco read my policy wording?", a: "Yes. Add the policy PDF and Reco quotes the relevant clauses back to the insurer." },
      {
        q: "Where do insurance complaints go in India?",
        a: "First to the insurer's grievance officer, then IRDAI's Bima Bharosa portal, and then the Insurance Ombudsman. Reco prepares each step.",
      },
      { q: "Will Reco talk to the hospital?", a: "It can email the hospital's insurance desk for documents. Calls are still on you for now." },
      { q: "Is my health data safe?", a: "Your documents are never stored on Reco's servers, and only what's needed for a message goes to the AI provider." },
    ],
  },

  // Travel
  {
    slug: "travel-assistant",
    category: "travel",
    icon: AirportIcon,
    name: "Personal travel assistant",
    blurb: "Rebookings, refunds and fixes while you're on the move.",
    title: "A personal travel assistant for when trips go wrong",
    description:
      "Cancelled trains, changed flights, bookings that don't match. Reco handles the emails and forms with airlines, hotels and travel sites while you travel.",
    h1: "Trip went sideways? Reco sorts it",
    sub: "Changes, cancellations and refunds with airlines, hotels and travel sites, handled while you get on with the trip.",
    card: {
      you: "Flight moved 5 hours and I'll miss my hotel check-in.",
      channel: "email",
      to: "Hotel front desk",
      draft: "My flight now lands at 1:40 am. Please hold the booking for late check-in and confirm the room isn't released.",
      result: "Late check-in confirmed",
    },
    save: [{ value: "₹3,000–₹20,000", label: "a typical refund or rebooking on a disrupted trip" }, TIME("5 hrs"), FREE],
    steps: [
      { title: "Forward your bookings", body: "Reco reads tickets and confirmations from your email." },
      { title: "Approve the fix", body: "It drafts the request to whoever can solve it." },
      { title: "Get updates", body: "Replies come back to the case, with the next step ready." },
    ],
    faqs: [
      { q: "Does Reco book tickets?", a: "Not yet. It handles changes, refunds and requests on bookings you already have." },
      {
        q: "Does it work with travel sites?",
        a: "Yes. It writes to MakeMyTrip, Goibibo, Cleartrip and others the same way it writes to airlines and hotels.",
      },
      {
        q: "Does it work when my Mac is closed?",
        a: "Today Reco runs on your Mac, so it works while your Mac is awake. Reco Cloud, coming later, will keep it going with the lid closed.",
      },
      { q: "Can it handle Indian Railways?", a: "It can draft TDR filings and refund requests for you to submit on IRCTC." },
    ],
  },
  {
    slug: "flight-compensation",
    category: "travel",
    icon: AirplaneTakeOff01Icon,
    name: "Flight compensation and refunds",
    blurb: "Cancelled, delayed or overbooked flights in India and abroad.",
    title: "Flight cancelled or delayed? Claim compensation in India",
    description:
      "Under DGCA rules, airlines owe you a refund and up to ₹10,000 compensation for late cancellations, and up to ₹20,000 if you're denied boarding. Reco claims it for you.",
    h1: "Flight cancelled? Get the compensation you're owed",
    sub: "DGCA rules say airlines owe you. Reco writes the claim, cites the rule and follows up.",
    card: {
      you: "IndiGo cancelled my Delhi to Goa flight the night before.",
      channel: "email",
      to: "IndiGo customer relations",
      draft: "6E 2142 on 14 Nov was cancelled with under 24 hours' notice. Under DGCA CAR Section 3 Series M Part IV, please refund the fare and pay compensation.",
      result: "Refund and ₹7,500 compensation",
    },
    save: [
      { value: "Up to ₹20,000", label: "if you're denied boarding on a domestic flight, under DGCA rules" },
      TIME("5 hrs"),
      FREE,
    ],
    steps: [
      { title: "Forward the ticket", body: "Reco reads the PNR, route and what happened." },
      { title: "Approve the claim", body: "It cites the exact DGCA rule and the amount due." },
      { title: "Escalate if ignored", body: "It follows up, then prepares a complaint on AirSewa." },
    ],
    faqs: [
      {
        q: "How much compensation for a cancelled flight in India?",
        a: "If the airline cancels without two weeks' notice and without a suitable alternative, DGCA rules set ₹5,000, ₹7,500 or ₹10,000 depending on flight time, plus a full refund.",
      },
      {
        q: "What if I was denied boarding?",
        a: "For overbooking, the airline owes 200% of the base fare plus fuel charge, up to ₹10,000, if it gets you there within 24 hours, and 400%, up to ₹20,000, if not.",
      },
      { q: "Does it work for international flights?", a: "Yes. Reco checks which rules apply, including EU261 for flights departing the EU." },
      {
        q: "Where do airline complaints go?",
        a: "To the airline first, then the government's AirSewa portal. Reco prepares both with your timeline.",
      },
    ],
  },
  {
    slug: "lost-baggage",
    category: "travel",
    icon: Luggage01Icon,
    name: "Lost or damaged baggage",
    blurb: "Delayed, lost or broken bags and the costs that followed.",
    title: "Lost or damaged baggage claim, handled for you",
    description:
      "Bag delayed, lost or damaged by the airline? Reco files the claim on time, adds your receipts and follows up until the airline pays.",
    h1: "Bag didn't make it? Reco files the claim",
    sub: "Delayed, lost or damaged. Reco gets the claim in on time, with your receipts, and follows up.",
    card: {
      you: "Air India lost my bag on the way back from Dubai.",
      channel: "form",
      to: "Air India baggage claim",
      draft: "PIR DXB AI 48211. Bag not delivered after 7 days. Claim for contents and essentials bought, receipts attached.",
      result: "Claim of ₹38,000 accepted",
    },
    save: [{ value: "₹10,000–₹1,00,000", label: "a typical claim for a lost bag and its contents" }, TIME("6 hrs"), FREE],
    steps: [
      { title: "Add the PIR and tag", body: "A photo of the report from the airport is enough." },
      { title: "Approve the claim", body: "Reco lists contents and essentials with receipts." },
      { title: "It chases payment", body: "It follows up until the claim is settled." },
    ],
    faqs: [
      {
        q: "How soon do I need to claim?",
        a: "For international flights under the Montreal Convention, report damage within 7 days and delay within 21 days of getting the bag. Reco tracks those dates.",
      },
      { q: "Can I claim for things I had to buy?", a: "Usually, yes, for reasonable essentials while your bag was delayed. Keep the receipts." },
      { q: "What if the airline offers too little?", a: "Reco shows you the offer and can push back with the rules and your receipts." },
      { q: "Does it work with Indian airlines?", a: "Yes, IndiGo, Air India, Akasa, SpiceJet and others." },
    ],
  },
  {
    slug: "hotel-refunds",
    category: "travel",
    icon: Hotel01Icon,
    name: "Hotel compensation and refunds",
    blurb: "Rooms not as booked, surprise charges and refused refunds.",
    title: "Hotel refund or compensation, without the back and forth",
    description:
      "Room not as advertised, overbooked or charged twice? Reco writes to the hotel and the booking site with your evidence and asks for a refund or compensation.",
    h1: "The room wasn't as booked. Get it made right",
    sub: "Wrong room, extra charges or an overbooked hotel. Reco asks the hotel and the booking site to fix it.",
    card: {
      you: "Booked a sea-view room on OYO, got a room facing the parking lot.",
      channel: "email",
      to: "OYO support",
      draft: "Booking OYO-77213: paid for a sea-view room, given a standard room. Requesting a refund of the ₹2,400 difference.",
      result: "₹2,400 refunded",
    },
    save: [{ value: "₹1,000–₹15,000", label: "a typical partial refund or compensation" }, TIME("3 hrs"), FREE],
    steps: [
      { title: "Share the booking", body: "Forward the confirmation and add photos." },
      { title: "Approve the request", body: "Reco writes to the hotel and the booking site together." },
      { title: "It follows through", body: "It tracks the refund until it reaches your account." },
    ],
    faqs: [
      { q: "Should I complain to the hotel or the booking site?", a: "Often both. Reco writes to each and keeps one timeline." },
      { q: "Can I still claim after checking out?", a: "Yes, as long as you have the booking and some evidence. Sooner is better." },
      { q: "Does it work for Airbnb stays?", a: "Yes. It drafts the request through Airbnb's resolution process." },
      { q: "Will it post a review?", a: "Only if you ask, and only after you approve the words." },
    ],
  },
  {
    slug: "rental-refunds",
    category: "travel",
    icon: Car01Icon,
    name: "Rental deposits and refunds",
    blurb: "Car, bike and home rentals that kept your deposit.",
    title: "Get your rental deposit back",
    description:
      "Car rental or flat deposit not returned, or charged for damage you didn't cause? Reco asks for the refund in writing, with your photos and the agreement.",
    h1: "Get your deposit back",
    sub: "Self-drive cars, bikes and flats. Reco asks for the deposit back, with your photos and the agreement.",
    card: {
      you: "The car rental kept ₹5,000 of my deposit for a scratch that was already there.",
      channel: "email",
      to: "Rental company support",
      draft: "Trip ZC-18842: the scratch is visible in my pickup photos (attached). Please refund the ₹5,000 deduction within 7 days.",
      result: "Full deposit refunded",
    },
    save: [{ value: "₹2,000–₹50,000", label: "a typical withheld deposit or deduction" }, TIME("4 hrs"), FREE],
    steps: [
      { title: "Add the agreement", body: "Plus pickup and return photos if you took them." },
      { title: "Approve the request", body: "Reco lays out the facts and asks for a date." },
      { title: "It follows up", body: "Then escalates to a formal complaint if needed." },
    ],
    faqs: [
      { q: "What evidence helps most?", a: "Photos with timestamps from pickup and return, and the rental agreement." },
      { q: "Does it work for a flat's security deposit?", a: "Yes. Reco can write to your landlord or the rental platform." },
      { q: "Can it send a legal notice?", a: "It can draft a firm notice for you to review. It isn't a lawyer, so check anything legal." },
      { q: "What if they stop replying?", a: "Reco follows up, then prepares a consumer complaint with your timeline." },
    ],
  },

  // Save money
  {
    slug: "cancellations",
    category: "save",
    icon: Cancel01Icon,
    name: "Cancel anything",
    blurb: "Gym memberships, orders, plans and bookings that won't let go.",
    title: "Cancel memberships, orders and bookings, the easy way",
    description:
      "Gym that won't cancel, an order stuck in transit, a plan with a hidden lock-in. Reco sends the cancellation in writing and makes sure it sticks.",
    h1: "Cancel it. For real this time",
    sub: "Gyms, plans, orders and bookings. Reco sends the cancellation in writing and checks it went through.",
    card: {
      you: "Cancel my gym membership, they keep asking me to visit in person.",
      channel: "email",
      to: "Gym membership desk",
      draft: "Please cancel membership M-2231 from today and stop all future charges. Please confirm in writing.",
      result: "Cancelled, no further charges",
    },
    save: [{ value: "₹1,500–₹30,000", label: "a typical year of charges you stop paying" }, TIME("2 hrs"), FREE],
    steps: [
      { title: "Say what to cancel", body: "Reco finds the account details in your email." },
      { title: "Approve the request", body: "It asks for written confirmation and a final bill." },
      { title: "It checks", body: "It watches for the next charge and pushes back if one comes." },
    ],
    faqs: [
      {
        q: "They say I have to cancel in person.",
        a: "A written cancellation is still a record. The Consumer Protection rules on dark patterns cover making cancellation needlessly hard.",
      },
      { q: "Will it cancel without asking me?", a: "Never. You approve every message before it goes." },
      { q: "Can it get a refund for unused months?", a: "It asks, and quotes the terms if they allow one." },
      { q: "What if they keep charging?", a: "Reco disputes the charge with the brand and prepares a bank dispute if needed." },
    ],
  },
  {
    slug: "subscriptions",
    category: "save",
    icon: RepeatOffIcon,
    name: "Subscription cancellation",
    blurb: "Streaming, apps and auto-debits you forgot about.",
    title: "Cancel subscriptions and stop auto-debits",
    description:
      "Find and cancel streaming, app and membership subscriptions, stop UPI and card auto-debits, and ask for refunds on charges after you cancelled.",
    h1: "Stop paying for things you don't use",
    sub: "Reco finds subscriptions in your inbox, cancels the ones you pick and stops the auto-debits.",
    card: {
      you: "I'm still being charged for a music app I cancelled in August.",
      channel: "email",
      to: "App billing support",
      draft: "I cancelled on 3 Aug but was charged ₹119 on 3 Sep, Oct and Nov. Please refund ₹357 and confirm no further charges.",
      result: "₹357 refunded",
    },
    save: [{ value: "₹3,000–₹12,000", label: "a typical year of forgotten subscriptions" }, TIME("2 hrs"), FREE],
    steps: [
      { title: "See what you pay for", body: "Reco lists subscriptions from receipts in your email." },
      { title: "Pick and approve", body: "It cancels the ones you choose and asks for refunds where due." },
      { title: "Stop the mandate", body: "It tells you how to revoke the UPI or card mandate too." },
    ],
    faqs: [
      {
        q: "Does it cancel UPI autopay?",
        a: "It guides you through revoking the mandate in your UPI app, which takes a minute. RBI rules let you cancel e-mandates at any time.",
      },
      {
        q: "Can I get money back after an auto-renewal?",
        a: "Often, if you ask quickly and haven't used the service. Reco asks, citing the dates.",
      },
      { q: "Does Reco see my bank statements?", a: "No. It works from receipts in your email and what you tell it." },
      { q: "Which subscriptions does it work with?", a: "Any that send email receipts: streaming, apps, news, cloud storage, memberships." },
    ],
  },
  {
    slug: "negotiate-bills",
    category: "save",
    icon: Invoice03Icon,
    name: "Negotiate bills",
    blurb: "Broadband, mobile, DTH and card fees, for less.",
    title: "Negotiate lower bills and waive fees",
    description:
      "Ask your broadband, mobile or DTH provider for a better plan, and your bank to waive annual fees or late charges. Reco writes the request and compares offers.",
    h1: "Pay less on the bills you already have",
    sub: "Broadband, mobile, DTH and card fees. Reco asks for better plans and waivers, and tells you what came back.",
    card: {
      you: "My broadband price went up again. Can you get it lower?",
      channel: "email",
      to: "Airtel Xstream support",
      draft: "I've been a customer for 4 years and my bill rose to ₹1,178. Please move me to a current plan at a similar speed or I'll need to switch.",
      result: "Moved to ₹799 plan",
    },
    save: [{ value: "₹2,000–₹8,000", label: "a typical yearly saving on one bill or card fee" }, TIME("2 hrs"), FREE],
    steps: [
      { title: "Pick a bill", body: "Reco reads your plan and price from the last bill." },
      { title: "Approve the ask", body: "It asks for a lower price or a fee waiver, politely and firmly." },
      { title: "Compare offers", body: "It shows you what came back. You decide." },
    ],
    faqs: [
      { q: "Does asking really work?", a: "Often. Retention teams have offers they don't advertise, and fee waivers are common for good customers." },
      { q: "Will it switch my provider?", a: "No. It asks and compares. Switching is your call." },
      { q: "Can it waive a credit card annual fee?", a: "It writes the request to your bank. Many waive it on request or on spends." },
      { q: "Is it a pain to set up?", a: "No. Forward one bill and Reco does the rest." },
    ],
  },

  // Resolve disputes
  {
    slug: "ecommerce-disputes",
    category: "resolve",
    icon: ShoppingBag02Icon,
    name: "E-commerce disputes",
    blurb: "Wrong item, fake product, refused return or missing order.",
    title: "Resolve e-commerce disputes with Flipkart, Amazon and more",
    description:
      "Wrong or fake product, return refused, order marked delivered but never came. Reco escalates to the seller, the platform and the grievance officer until it's fixed.",
    h1: "Wrong item, refused return? Reco takes it up",
    sub: "With the seller, the platform and its grievance officer, until it's fixed.",
    card: {
      you: "Flipkart marked my order delivered but it never came.",
      channel: "email",
      to: "Flipkart grievance officer",
      draft: "Order OD43281907 shows delivered on 9 Nov but was not received. Two support tickets were closed. Please investigate and refund ₹8,990.",
      result: "Refund of ₹8,990 issued",
    },
    save: [{ value: "₹1,000–₹50,000", label: "a typical disputed order" }, TIME("5 hrs"), FREE],
    steps: [
      { title: "Share the order", body: "Order ID, photos and what support said so far." },
      { title: "Approve the escalation", body: "Reco goes past chat support to the grievance officer." },
      { title: "File if needed", body: "It prepares a National Consumer Helpline complaint." },
    ],
    faqs: [
      {
        q: "Do platforms have to respond?",
        a: "Yes. Under the Consumer Protection (E-Commerce) Rules, 2020, the grievance officer must acknowledge within 48 hours and resolve within a month.",
      },
      { q: "Which platforms does it work with?", a: "Flipkart, Amazon, Myntra, Meesho, Ajio, Nykaa, Tata CLiQ and others." },
      { q: "What if the seller is the problem?", a: "Reco holds the platform responsible too, since the order was placed through it." },
      { q: "Can it post on X if they ignore me?", a: "If you want. It drafts the post and only publishes after you approve it." },
    ],
  },
  {
    slug: "traffic-challan-disputes",
    category: "resolve",
    icon: TicketStarIcon,
    name: "Parking and challan disputes",
    blurb: "Wrong e-challans, unfair parking fines and towing charges.",
    title: "Dispute a wrong e-challan or parking fine",
    description:
      "Got an e-challan for a car that wasn't yours or a parking fine that doesn't add up? Reco prepares the dispute with your evidence for the traffic police or court portal.",
    h1: "Wrong challan? Dispute it properly",
    sub: "Wrong number plate, wrong place, wrong time. Reco prepares the dispute with your evidence.",
    card: {
      you: "Got a speeding challan in Pune. My car was parked in Bengaluru that day.",
      channel: "complaint",
      to: "Traffic police grievance",
      draft: "E-challan for KA 03 MX 4412 on 6 Nov in Pune. The vehicle was in Bengaluru (FASTag and parking receipts attached). Requesting cancellation.",
      result: "Challan withdrawn",
    },
    save: [{ value: "₹500–₹10,000", label: "a typical fine you shouldn't have to pay" }, TIME("3 hrs"), FREE],
    steps: [
      { title: "Add the challan", body: "A screenshot or the challan number." },
      { title: "Add your evidence", body: "Photos, receipts, FASTag or location history." },
      { title: "Approve and submit", body: "Reco drafts the dispute for the right portal." },
    ],
    faqs: [
      {
        q: "Where are e-challans disputed?",
        a: "Usually through the state traffic police's grievance channel or the Virtual Courts portal. Reco tells you which applies and drafts it.",
      },
      { q: "Will Reco pay the fine?", a: "No. It never makes payments." },
      { q: "What evidence works?", a: "Anything that shows where the vehicle really was: receipts, FASTag records, photos." },
      { q: "Mall or private parking fines?", a: "Reco can dispute those with the operator and draft a consumer complaint." },
    ],
  },

  // Everyday errands
  {
    slug: "complaint-filing",
    category: "everyday",
    icon: FileValidationIcon,
    name: "Complaint filing",
    blurb: "National Consumer Helpline, RBI, IRDAI and AirSewa, done right.",
    title: "File a consumer complaint in India, done right",
    description:
      "Reco prepares complaints for the National Consumer Helpline, RBI's ombudsman, IRDAI and AirSewa with your timeline and evidence, so they're complete the first time.",
    h1: "A complaint that's complete the first time",
    sub: "National Consumer Helpline, RBI, IRDAI, AirSewa. Reco fills it in with your timeline and evidence.",
    card: {
      you: "The bank hasn't fixed a wrong charge for 40 days.",
      channel: "complaint",
      to: "RBI Complaint Management System",
      draft: "Disputed charge of ₹12,400 raised with HDFC Bank on 2 Oct (ref 88213). No resolution after 30 days. Requesting reversal.",
      result: "Charge reversed",
    },
    save: [{ value: "Hours", label: "of finding the right portal and filling it in" }, TIME("4 hrs"), FREE],
    steps: [
      { title: "Pick the case", body: "Reco already has the timeline and evidence." },
      { title: "Review the form", body: "It fills the portal's fields for you to check." },
      { title: "Track it", body: "It notes the complaint number and follows up." },
    ],
    faqs: [
      {
        q: "Which portals does it know?",
        a: "The National Consumer Helpline (consumerhelpline.gov.in), e-Daakhil for consumer commissions, RBI's CMS, IRDAI's Bima Bharosa and AirSewa.",
      },
      {
        q: "When can I go to RBI?",
        a: "If your bank doesn't resolve a complaint within 30 days, or you're unhappy with its reply, you can file with the RBI Ombudsman.",
      },
      { q: "Does Reco submit for me?", a: "It fills the form and shows it to you. Nothing is submitted without your approval." },
      { q: "Is this legal advice?", a: "No. Reco helps you file clearly. For a court case, talk to a lawyer." },
    ],
  },
  {
    slug: "inquiries",
    category: "everyday",
    icon: Search01Icon,
    name: "Information and availability",
    blurb: "Ask ten stores or service centres at once and get one answer.",
    title: "Ask stores and service centres for you, all at once",
    description:
      "Need a spare part, a price or a status? Reco emails and fills contact forms at several places at once and brings back one clear answer.",
    h1: "Ask everyone at once. Get one answer",
    sub: "Stock, prices, repair status. Reco asks around and tells you what came back.",
    card: {
      you: "Who has the 1.5 ton Daikin AC in stock near Koramangala?",
      channel: "form",
      to: "4 stores nearby",
      draft: "Do you have the Daikin FTKF50 1.5 ton in stock for delivery this week, and what's your best price?",
      result: "2 in stock, best ₹41,990",
    },
    save: [{ value: "₹1,000+", label: "typical difference between the first and best quote" }, TIME("2 hrs"), FREE],
    steps: [
      { title: "Ask your question", body: "In plain words, with the area if it matters." },
      { title: "Approve the outreach", body: "Reco writes to the places that can answer." },
      { title: "Read one summary", body: "It collects replies into one answer." },
    ],
    faqs: [
      { q: "Does it call people?", a: "Not yet. It uses email, contact forms and websites." },
      { q: "How does it find who to ask?", a: "It searches the web for stores and service centres, and you approve the list." },
      { q: "Will they know it's Reco?", a: "Messages go from your own email, written as you." },
      { q: "Can it check a repair's status?", a: "Yes. Give it the job number and it asks for an update." },
    ],
  },
  {
    slug: "appointments",
    category: "everyday",
    icon: Calendar03Icon,
    name: "Appointment booking",
    blurb: "Service centre visits, technician slots and repairs.",
    title: "Book service centre and technician appointments",
    description:
      "Reco books technician visits and service centre slots through brand websites and forms, confirms the time and follows up if nobody turns up.",
    h1: "Book the visit. Make sure they show up",
    sub: "Technicians and service centres. Reco books the slot, confirms it and chases no-shows.",
    card: {
      you: "Book a Samsung technician for my washing machine this weekend.",
      channel: "form",
      to: "Samsung service request",
      draft: "Model WW80T4040, error 4C, under warranty. Preferred slot: Saturday 10 am to 2 pm. Address from your saved details.",
      result: "Visit booked for Saturday",
    },
    save: [{ value: "₹0", label: "for a visit that's covered by your warranty" }, TIME("2 hrs"), FREE],
    steps: [
      { title: "Say what needs fixing", body: "Model and problem, or a photo of the label." },
      { title: "Approve the booking", body: "Reco fills the brand's service form with your details." },
      { title: "It confirms", body: "And follows up if the technician doesn't come." },
    ],
    faqs: [
      {
        q: "Does it share my address with the AI?",
        a: "No. Personal details stay in a local vault. The AI sees placeholders, and the real values are filled in only when the form is sent.",
      },
      { q: "Which brands does it work with?", a: "Any with an online service request form or email: Samsung, LG, Whirlpool, Daikin and more." },
      { q: "What if they don't show up?", a: "Reco asks for a new slot and a reason, and escalates repeat no-shows." },
      { q: "Can it book doctor appointments?", a: "Not yet. It's focused on brands and services for now." },
    ],
  },
];

export const useCaseBySlug = (slug: string) => USE_CASES.find((u) => u.slug === slug);
export const useCasesIn = (c: CategoryId) => USE_CASES.filter((u) => u.category === c);
