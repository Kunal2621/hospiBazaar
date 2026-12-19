-- Replace internal spec references in platform_settings descriptions with admin-facing language.
UPDATE platform_settings SET description = 'Max cart or order total (INR) payable online. Orders above this amount are routed to manual handling by the team.' WHERE setting_key = 'online_order_cap';
UPDATE platform_settings SET description = 'Message shown to buyers when the online payment limit is exceeded.' WHERE setting_key = 'online_cap_message';
UPDATE platform_settings SET description = 'Counter offers are allowed only when the unit price is above this amount (INR).' WHERE setting_key = 'negotiation_min_unit_price';
UPDATE platform_settings SET description = 'Open negotiations close automatically after this many days without a message.' WHERE setting_key = 'negotiation_inactivity_days';
UPDATE platform_settings SET description = 'Hours an agreed negotiated price remains locked in the cart.' WHERE setting_key = 'price_lock_hours';
UPDATE platform_settings SET description = 'Days after delivery or installation before the order auto-confirms if the buyer takes no action.' WHERE setting_key = 'delivery_auto_confirm_days';
UPDATE platform_settings SET description = 'Platform fee percentage on completed order subtotal (before GST), deducted from supplier payout.' WHERE setting_key = 'platform_fee_percent';
UPDATE platform_settings SET description = 'When hospitals must complete account verification (before placing their first order).' WHERE setting_key = 'buyer_verification_required_for';
