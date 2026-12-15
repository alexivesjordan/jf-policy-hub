# Commercial invoices

Office route: `/logistics/commercial-invoices`. The old `/sales/commercial-invoices` path redirects there.

Access is `logistics.can_use()`: Logistics view or edit. A field engineer is not turned away when that grant is present. An Operations or Sales grant does not open it.

Lookup and issue re-read the Cin7 sale on the server. Previews are watermarked and are not saved. Issued invoices are numbered `CI-YYYY-0001`, stored with the PDF, and cannot be edited. An admin can void one with a reason.

Seller details are fixed in server config: Jordan Fitness Ltd, both EORIs, VAT `GB385438070`, company number `12798165`.
