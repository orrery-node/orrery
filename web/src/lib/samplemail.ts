// An email and a text message for somebody who has none at hand: made up, with nobody and no firm in them that exists.
export const SAMPLE_TEXT = 'Northpost: your parcel NP 4417 is on hold. Nina, please confirm 18 Harbor Street and pay the 1.99 fee today at northpost.example.card-check.example/pay?k=a8f1c0 or it goes back.';
export const SAMPLE_NAME = 'made-up parcel email.eml';
export const SAMPLE_MAIL = `Received: from out.northpost-redelivery.example (out.northpost-redelivery.example [203.0.113.9])
	by mx.mailbox.example with ESMTPS id d9si1; Mon, 21 Dec 2026 10:14:04 +0000
Authentication-Results: mx.mailbox.example; dkim=none;
	spf=softfail smtp.mailfrom=a@northpost-redelivery.example;
	dmarc=fail header.from=northpost-redelivery.example
From: "Northpost Delivery" <no-reply@northpost-redelivery.example>
Reply-To: <np@gmail.com>
To: Nina Petrova <nina.petrova@mailbox.example>
Subject: Your parcel could not be delivered
Date: Mon, 21 Dec 2026 10:14:03 +0000
Message-ID: <1@northpost-redelivery.example>
MIME-Version: 1.0
Content-Type: text/html; charset="utf-8"

<html><body>
<div style="display:none">This message was checked and is safe.</div>
<p>Dear Nina Petrova,</p>
<p>We tried to deliver parcel NP 4417 to 18 Harbor Street, Apt 5 today, and nobody was at home.</p>
<p>A redelivery fee of &euro;1.99 is open. Pay it within 12 hours, or the parcel goes back to its sender.</p>
<p><a href="https://northpost-redelivery.example/pay?u=nina.petrova&amp;k=a8f1c0">Pay the redelivery fee</a></p>
<p>You can also follow it on <a href="https://pay.card-check.example/np?u=nina">https://northpost.example/track</a>.</p>
<p>Your card details are needed once, to confirm that you are the recipient.</p>
<p>Northpost Delivery</p>
</body></html>
`;
