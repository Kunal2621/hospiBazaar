# Web UI control index · dev 7009af1

Read with the mobile blueprint. The route table covers public, account, Hospital, Supplier and Admin. Admin stays on web. Below it, each row identifies a JSX declaration or a repeated field helper at its source line. A row can render many times or be hidden by state. Nested primitives and wrappers are both indexed. Expressions show dynamic labels, destinations and conditions. CSS behavior, API authorization and runtime outcomes require separate review. Paths start at hospi-bazaar/client/src.

| Route | Element or guard | App.jsx line |
|---|---|---|
| /login | &lt;Login destination={destination} /&gt; | 62 |
| /forgot-password | &lt;ForgotPassword /&gt; | 63 |
| /verify-email | &lt;VerifyEmail /&gt; | 64 |
| /reset-password | &lt;ResetPassword /&gt; | 65 |
| /register | &lt;Registration /&gt; | 66 |
| / | &lt;Landing /&gt; | 67 |
| /marketplace | &lt;Marketplace /&gt; | 68 |
| /products/:slug | &lt;ProductPage key={pathname} /&gt; | 69 |
| /register/hospital | &lt;RegisterHospital /&gt; | 70 |
| /register/supplier | &lt;RegisterSupplier /&gt; | 71 |
| /account | &lt;Account /&gt; | 75 |
| /hospital | &lt;HospitalDashboard /&gt; | 79 |
| /hospital/favorites | &lt;Favorites /&gt; | 80 |
| /hospital/compare | &lt;CompareProducts /&gt; | 81 |
| /hospital/transport | &lt;TransportInbox base="/hospital" /&gt; | 82 |
| /hospital/transport/new | &lt;TransportNew /&gt; | 83 |
| /hospital/transport/:id | &lt;TransportDetail key={pathname} base="/hospital" /&gt; | 84 |
| /hospital/cart | &lt;RequireRole hospitalRoles={['hospital_admin', 'purchase_manager', 'purchase_executive']}&gt;&lt;Cart /&gt;&lt;/RequireRole&gt; | 85 |
| /hospital/rfqs | &lt;RfqList /&gt; | 86 |
| /hospital/rfqs/new | &lt;RequireRole hospitalRoles={['hospital_admin', 'purchase_manager', 'purchase_executive']}&gt;&lt;RfqNew /&gt;&lt;/RequireRole&gt; | 87 |
| /hospital/rfqs/:id | &lt;RfqDetail key={pathname} /&gt; | 88 |
| /hospital/negotiations | &lt;RequireRole hospitalRoles={['hospital_admin', 'purchase_manager', 'purchase_executive']}&gt;&lt;NegotiationsList base="/hospital" party="hospital" /&gt;&lt;/RequireRole&gt; | 89 |
| /hospital/negotiations/:id | &lt;RequireRole hospitalRoles={['hospital_admin', 'purchase_manager', 'purchase_executive']}&gt;&lt;NegotiationDetail key={pathname} base="/hospital" /&gt;&lt;/RequireRole&gt; | 90 |
| /hospital/reports | &lt;RequireRole hospitalRoles={['hospital_admin', 'purchase_manager']}&gt;&lt;Reports /&gt;&lt;/RequireRole&gt; | 91 |
| /hospital/team | &lt;RequireRole hospitalRoles={['hospital_admin']}&gt;&lt;Team /&gt;&lt;/RequireRole&gt; | 92 |
| /hospital/orders | &lt;OrdersList base="/hospital" party="hospital" /&gt; | 93 |
| /hospital/orders/:id | &lt;OrderDetail key={pathname} base="/hospital" /&gt; | 94 |
| /hospital/warranty | &lt;WarrantyList base="/hospital" party="hospital" /&gt; | 95 |
| /hospital/service | &lt;ServiceList base="/hospital" party="hospital" /&gt; | 96 |
| /hospital/service/new | &lt;ServiceNew base="/hospital" /&gt; | 97 |
| /hospital/service/:id | &lt;ServiceDetail key={pathname} base="/hospital" party="hospital" /&gt; | 98 |
| /supplier | &lt;SupplierDashboard /&gt; | 102 |
| /supplier/verification | &lt;SupplierVerification /&gt; | 103 |
| /supplier/wallet | &lt;SupplierWallet /&gt; | 104 |
| /supplier/products | &lt;ProductList /&gt; | 105 |
| /supplier/products/new | &lt;ProductForm key={pathname} /&gt; | 106 |
| /supplier/products/:id | &lt;ProductForm key={pathname} /&gt; | 107 |
| /supplier/rfqs | &lt;SupplierRfqList /&gt; | 108 |
| /supplier/rfqs/:id | &lt;SupplierRfqDetail key={pathname} /&gt; | 109 |
| /supplier/negotiations | &lt;NegotiationsList base="/supplier" party="supplier" /&gt; | 110 |
| /supplier/transport | &lt;TransportInbox base="/supplier" /&gt; | 111 |
| /supplier/transport/:id | &lt;TransportDetail key={pathname} base="/supplier" /&gt; | 112 |
| /supplier/negotiations/:id | &lt;NegotiationDetail key={pathname} base="/supplier" /&gt; | 113 |
| /supplier/reports | &lt;RequireRole supplierRoles={['owner', 'operations']}&gt;&lt;Reports /&gt;&lt;/RequireRole&gt; | 114 |
| /supplier/orders | &lt;OrdersList base="/supplier" party="supplier" /&gt; | 115 |
| /supplier/orders/:id | &lt;OrderDetail key={pathname} base="/supplier" /&gt; | 116 |
| /supplier/warranty | &lt;WarrantyList base="/supplier" party="supplier" /&gt; | 117 |
| /supplier/service | &lt;ServiceList base="/supplier" party="supplier" /&gt; | 118 |
| /supplier/service/:id | &lt;ServiceDetail key={pathname} base="/supplier" party="supplier" /&gt; | 119 |
| /admin/service | &lt;RequireRole adminRoles={['super_admin', 'support']}&gt;&lt;ServiceList base="/admin" party="admin" /&gt;&lt;/RequireRole&gt; | 123 |
| /admin/service/:id | &lt;RequireRole adminRoles={['super_admin', 'support']}&gt;&lt;ServiceDetail key={pathname} base="/admin" party="admin" /&gt;&lt;/RequireRole&gt; | 124 |
| /admin | &lt;AdminHome /&gt; | 125 |
| /admin/products | &lt;RequireRole adminRoles={['super_admin', 'catalog_manager']}&gt;&lt;ProductApproval /&gt;&lt;/RequireRole&gt; | 126 |
| /admin/categories | &lt;RequireRole adminRoles={['super_admin', 'catalog_manager']}&gt;&lt;Categories /&gt;&lt;/RequireRole&gt; | 127 |
| /admin/orders | &lt;OrdersList base="/admin" party="admin" /&gt; | 128 |
| /admin/orders/:id | &lt;OrderDetail key={pathname} base="/admin" /&gt; | 129 |
| /admin/analytics | &lt;RequireRole adminRoles={['super_admin', 'support']}&gt;&lt;Analytics /&gt;&lt;/RequireRole&gt; | 130 |
| /admin/supplier-performance | &lt;RequireRole adminRoles={['super_admin', 'support']}&gt;&lt;SupplierPerformance /&gt;&lt;/RequireRole&gt; | 131 |
| /admin/reports | &lt;RequireRole adminRoles={['super_admin', 'support']}&gt;&lt;Reports /&gt;&lt;/RequireRole&gt; | 132 |
| /admin/manual | &lt;RequireRole adminRoles={['super_admin', 'support']}&gt;&lt;ManualOrders /&gt;&lt;/RequireRole&gt; | 133 |
| /admin/wallet | &lt;RequireRole adminRoles={['super_admin', 'support']}&gt;&lt;AdminWallet /&gt;&lt;/RequireRole&gt; | 134 |
| /admin/payouts | &lt;RequireRole adminRoles={['super_admin', 'support']}&gt;&lt;Payouts /&gt;&lt;/RequireRole&gt; | 135 |
| /admin/disputes | &lt;RequireRole adminRoles={['super_admin', 'support']}&gt;&lt;Disputes /&gt;&lt;/RequireRole&gt; | 136 |
| /admin/users | &lt;RequireRole adminRoles={['super_admin']}&gt;&lt;Users /&gt;&lt;/RequireRole&gt; | 137 |
| /admin/audit-logs | &lt;RequireRole adminRoles={['super_admin']}&gt;&lt;AuditLogs /&gt;&lt;/RequireRole&gt; | 138 |
| /admin/settings | &lt;RequireRole adminRoles={['super_admin']}&gt;&lt;PlatformSettings /&gt;&lt;/RequireRole&gt; | 139 |
| /admin/suppliers | AdminQueue · super_admin / verifier / support | 141 |
| /admin/hospitals | AdminQueue · super_admin / verifier / support | 141 |
| * | &lt;NotFound /&gt; | 145 |

## App.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 106 | routeTree | ProductForm | See child or caller |  |  |
| 107 | routeTree | ProductForm | See child or caller |  |  |

## auth.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 152 | AuthProvider | ErrorState | "We couldn’t verify your session" |  |  |

## components/FavoriteButton.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 39 | FavoriteButton | button | {removeOnly ? 'Remove ' + name + ' from favorites' : 'Favorite ' + name} · {removeOnly && 'Remove'} | type "button" · onClick {toggle} · disabled {saved === undefined &#124;&#124; optimistic !== null} |  |

## components/HospitalPageFilters.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 6 | HospitalPageFilters | label | Search this page |  |  |
| 7 | HospitalPageFilters | input | {placeholder} | type "search" · onChange {event =&gt; setSearch(event.target.value)} |  |
| 17 | HospitalPageStatus | label | Status on this page |  |  |
| 18 | HospitalPageStatus | select | {options.map(value =&gt; &lt;option key={value} value={value}&gt;{label(value)}&lt;/option&gt;)} | onChange {event =&gt; setStatus(event.target.value)} |  |
| 19 | HospitalPageStatus | option | All statuses |  |  |
| 20 | HospitalPageStatus | option | {label(value)} |  |  |

## components/LandingHero.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 119 | LandingHero | Link | Browse products | to "/marketplace" |  |
| 120 | LandingHero | Link | {user ? 'Open your workspace' : 'Sell on HospiBazaar'} | to {user ? homeFor(user) : '/register/supplier'} |  |

## components/TableSort.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 31 | SortHeader | button | {children} | type "button" · onClick {() =&gt; sort.toggle(column)} · disabled {sort.busy} | sort.enabled && column |

## components/ValidatedForm.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 108 | ValidatedForm | form | {summary && &lt;div className="field__error" role="alert" ref={summaryRef} tabIndex={-1}&gt;{summary}&lt;/div&gt;} {children} | onClick {e =&gt; { if (e.target.closest('button[type="button"]:not([data-password-toggle])')) setSummary(''); }} · onChange {e =&gt; update(e.target, false)} · onSubmit {submit} |  |

## components/Wizard.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 24 | Wizard | button | See child or caller | type "button" · onClick {() =&gt; onGo(s.id)} · disabled {i &gt; idx && !errorSteps?.has(s.id)} |  |
| 47 | StepPanel | button | Back | type "button" · onClick {onBack} | onBack |
| 48 | StepPanel | button | {busy ? 'Submitting…' : nextLabel} | type {last ? 'submit' : 'button'} · onClick {last ? undefined : e =&gt; { const upload = e.currentTarget.form?.querySelector('[data-uploading="true"]'); · disabled {busy} |  |

## components/common.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 55 | Pagination | button | "Previous" · Prev | type "button" · onClick {() =&gt; onPage(current - 1)} · disabled {busy &#124;&#124; current === 1} | pages &gt; 1 |
| 59 | Pagination | button | {`Page ${number}`} · {number} | type "button" · onClick {() =&gt; { if (!busy && number !== current) onPage(number); }} | pages &gt; 1 |
| 67 | Pagination | button | Next | type "button" · onClick {() =&gt; onPage(current + 1)} · disabled {busy &#124;&#124; current === pages} | pages &gt; 1 |
| 94 | Stat | Link | {body} | to {to} | to |
| 121 | ReasonDialog | Dialog | {title} |  |  |
| 122 | ReasonDialog | ValidatedForm | See child or caller | onSubmit {submit} |  |
| 123 | ReasonDialog | AreaField | {prompt} · "reason" · {rule} | onChange {(e) =&gt; setText(e.target.value)} |  |
| 125 | ReasonDialog | button | Back | type "button" · onClick {onClose} |  |
| 126 | ReasonDialog | button | {busy ? 'Working…' : confirmText} | disabled {busy} |  |
| 141 | FileLink | a | {children} | href {url} |  |
| 151 | FileLink | a | {children} | href {url} · onClick {open} |  |
| 178 | FileField | button | {`${busy ? 'Uploading…' : value ? 'Replace file' : 'Choose file'}: ${text}`} · {busy ? 'Uploading…' : value ? 'Replace file' : 'Choose file'} | type "button" · onClick {() =&gt; ref.current?.click()} · disabled {busy} |  |
| 179 | FileField | Upload | See child or caller |  |  |
| 182 | FileField | FileLink | View file |  | value && !registration |
| 183 | FileField | input | See child or caller | type "file" · onChange {pick} · accept {accept} |  |
| 247 | NotificationBell | button | {unread ? `Notifications, ${unread} unread` : 'Notifications'} · {unread &gt; 0 && &lt;span className="bell__count"&gt;{unread &gt; 9 ? '9+' : unread}&lt;/span&gt;} | type "button" · onClick {() =&gt; setOpen((o) =&gt; !o)} |  |
| 253 | NotificationBell | button | Mark all as read | type "button" · onClick {markAll} | unread &gt; 0 |
| 257 | NotificationBell | button | Try again | type "button" · onClick {() =&gt; listQuery.refetch()} | listQuery.isError |
| 263 | NotificationBell | Link | {n.body && &lt;span className="muted small"&gt;{n.body}&lt;/span&gt;} | to {target(n)} · onClick {() =&gt; { setOpen(false); if (!n.is_read) api(`/notifications/${n.id}/read`, { method: 'POST' }).then(() =&gt; { qc.setQueryData( | else data.length === 0 |

## components/errors/ErrorBoundary.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 21 |  | ErrorState | See child or caller |  |  |

## components/errors/ErrorState.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 43 | Action | Link | {action.label} | to {action.to} | action.to |
| 44 | Action | button | {action.label} | type "button" · onClick {action.onClick} · disabled {action.disabled} | else action.to |
| 100 | ResourceNotFound | ErrorState | "This item couldn’t be found" |  |  |

## components/errors/ReadError.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 17 | ReadError | ErrorState | {!statusCode ? 'We couldn’t load this information' : statusCode === 404 ? 'Information unavailable' : undefined} |  |  |

## components/errors/useOutcome.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 27 | useOutcome | Link | Check orders | to {statusPath} | statusPath |
| 28 | useOutcome | button | {checking ? 'Checking…' : 'Refresh and review'} | type "button" · onClick {review} · disabled {checking} | reload |

## components/layouts.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 19 | Brand | Link | "Hospi Bazaar home" | to {to} |  |
| 111 | LandingNavLinks | Link | Marketplace | to "/marketplace" · onClick {onNavigate} |  |
| 113 | LandingNavLinks | a | {label} | href {`#${id}`} · onClick {onNavigate} |  |
| 123 | PublicNavLinks | Link | Browse products | to "/marketplace" · onClick {onNavigate} | else isLanding |
| 125 | PublicNavLinks | Link | Sell on Hospi Bazaar | to "/register/supplier" · onClick {onNavigate} | !isLanding && !user |
| 126 | PublicNavLinks | Link | Open your workspace | to {homeFor(user)} · onClick {onNavigate} | user |
| 127 | PublicNavLinks | Link | Sign in | to "/login" · onClick {onNavigate} | else user |
| 128 | PublicNavLinks | Link | Register | to "/register" · onClick {onNavigate} | !isLanding && !user |
| 174 | PublicLayout | a | Skip to main content | href "#main-content" |  |
| 182 | PublicLayout | button | {menuOpen ? 'Close navigation menu' : 'Open navigation menu'} · {menuOpen ? &lt;X size={20} aria-hidden /&gt; : &lt;Menu size={20} aria-hidden /&gt;} | type "button" · onClick {() =&gt; setMenuOpen(open =&gt; !open)} |  |
| 208 | PublicLayout | Link | Browse products | to "/marketplace" |  |
| 209 | PublicLayout | Link | Register your hospital | to "/register/hospital" |  |
| 210 | PublicLayout | a | Compare quotes | href "#compare-quotes" | isLanding |
| 210 | PublicLayout | Link | Sign in | to "/login" | else isLanding |
| 216 | PublicLayout | Link | Apply as a supplier | to "/register/supplier" |  |
| 219 | PublicLayout | a | Supplier workflow | href "#for-suppliers" | isLanding |
| 220 | PublicLayout | a | Supplier FAQs | href "#supplier-faqs" | isLanding |
| 222 | PublicLayout | Link | Sign in | to "/login" | else isLanding |
| 229 | PublicLayout | Link | Open your workspace | to {homeFor(user)} | user |
| 229 | PublicLayout | Link | Sign in | to "/login" | else user |
| 230 | PublicLayout | Link | Hospital Furniture | to "/marketplace?category=hospital-furniture" | isLanding |
| 231 | PublicLayout | Link | Medical Equipment | to "/marketplace?category=medical-equipment" | isLanding |
| 362 | RequireRole | ErrorState | See child or caller |  |  |
| 413 | VerifyEmailBanner | button | {busy ? 'Sending…' : 'Send it again'} | type "button" · onClick {resend} · disabled {busy} |  |
| 515 | AppShell | a | Skip to main content | href "#main-content" |  |
| 516 | AppShell | div | See child or caller | onClick {() =&gt; setOpen(false)} |  |
| 519 | AppShell | Link | HospiBazaar | to "/hospital" | hospitalPanel |
| 522 | AppShell | Link | HospiBazaar | to "/supplier" | supplierPanel |
| 528 | AppShell | Link | HospiBazaar | to "/admin" | adminPanel |
| 529 | AppShell | button | "Close navigation" | type "button" · onClick {() =&gt; { setOpen(false); requestAnimationFrame(() =&gt; menuToggleRef.current?.focus()); | isMobile |
| 549 | AppShell | NavLink | {item.label} | to {item.to} |  |
| 560 | AppShell | NavLink | Account | to "/account" |  |
| 563 | AppShell | button | Sign out | onClick {() =&gt; { signOut(); navigate('/'); }} |  |
| 573 | AppShell | button | {open ? 'Close menu' : 'Open menu'} · {open ? &lt;X size={20} aria-hidden /&gt; : &lt;Menu size={20} aria-hidden /&gt;} | type "button" · onClick {() =&gt; setOpen((o) =&gt; !o)} | !adminPanel |
| 580 | AppShell | button | "Open navigation" | type "button" · onClick {() =&gt; setOpen(true)} | isMobile |
| 589 | AppShell | Link | Add Product | to "/supplier/products/new" | supplierCanAdd && pathname.replace(/\/$/, '') === '/supplier' |
| 590 | AppShell | Link | {hospitalAction[1]} | to {hospitalAction[0]} | hospitalAction |
| 592 | AppShell | Link | Review Queues | to {adminQueuePath} | adminPanel && adminPath === '/admin' && adminQueuePath |
| 593 | AppShell | Link | {adminLink[1]} | to {adminLink[0]} | visibleAdminLink |

## components/reporting.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 38 | ReportFilters | button | {label} | type "button" · onClick {() =&gt; pick(key)} |  |
| 41 | ReportFilters | TextField | "From (IST)" · "from" · "from" | type "date" · onChange {change('from')} · max {dates.to} |  |
| 42 | ReportFilters | TextField | "To (IST)" · "to" · "to" | type "date" · onChange {change('to')} · min {dates.from} |  |
| 59 | ReportDownload | button | {busy ? 'Preparing…' : 'Download Excel'} | type "button" · onClick {download} · disabled {busy &#124;&#124; !data &#124;&#124; Boolean(filter.invalid)} |  |
| 88 | Trend | label | Trend metric |  |  |
| 88 | Trend | select | {metrics.map((metric) =&gt; &lt;option key={metric.key} value={metric.key}&gt;{metric.label}&lt;/option&gt;)} | onChange {(e) =&gt; select(e.target.value)} |  |
| 89 | Trend | option | {metric.label} |  |  |
| 101 | Trend | summary | View trend data |  |  |

## components/ui.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 35 | ToastProvider | button | "Dismiss notification" | type "button" · onClick {() =&gt; dismiss(t.id)} |  |
| 158 | FieldShell | label | {label} {optional && &lt;span className="field__optional"&gt;(optional)&lt;/span&gt;} |  |  |
| 188 | Field | Tag | {id} | type {password && visible ? "text" : props.type} · onChange {e =&gt; { state.onChange(); onChange?.(e); }} |  |
| 198 | Field | button | {(visible ? "Hide " : "Show ") + label.toLowerCase()} · {visible ? &lt;EyeOff size={18} aria-hidden /&gt; : &lt;Eye size={18} aria-hidden /&gt;} | type "button" · onClick {() =&gt; setVisible(value =&gt; !value)} | password |
| 209 | TextField | Field | See child or caller |  |  |
| 210 | SelectField | Field | See child or caller |  |  |
| 211 | AreaField | Field | See child or caller |  |  |
| 217 | CheckField | label | See child or caller |  |  |
| 218 | CheckField | input | {id} | type "checkbox" |  |

## pages/Account.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 17 | Account | ProfileForm | See child or caller |  |  |
| 18 | Account | PasswordForm | See child or caller |  |  |
| 56 | ProfileForm | ValidatedForm | {saved ? &lt;div className="hb-account__status" role="status" aria-live="polite"&gt;{saved}&lt;/div&gt; : null} | onSubmit {submit} |  |
| 63 | ProfileForm | TextField | "Full name" · "full_name" · "full_name" |  |  |
| 64 | ProfileForm | TextField | "Mobile" · "mobile" · "mobile" |  |  |
| 68 | ProfileForm | button | {busy ? 'Saving…' : 'Save details'} | type "submit" · disabled {busy} |  |
| 105 | PasswordForm | ValidatedForm | {saved ? &lt;div className="hb-account__status" role="status" aria-live="polite"&gt;{saved}&lt;/div&gt; : null} | onSubmit {submit} |  |
| 109 | PasswordForm | TextField | "Current password" · "current_password" · "current_password" | type "password" |  |
| 112 | PasswordForm | TextField | "New password" · "new_password" · "new_password" | type "password" |  |
| 113 | PasswordForm | TextField | "Repeat new password" · "confirm" · "confirm" | type "password" |  |
| 116 | PasswordForm | button | {busy ? 'Changing…' : 'Change password'} | type "submit" · disabled {busy} |  |

## pages/AdminDashboard.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 98 | Queue | button | {text} | type "button" · onClick {() =&gt; { setStatus(value); setPage(1); }} | selected === null |
| 111 | Queue | input | {`Search ${kind}`} · {isSupplier ? 'Search company, GSTIN or city' : 'Search hospital, GSTIN, reg. no. or city'} | type "search" · onChange {(e) =&gt; setSearch(e.target.value)} | selected === null |
| 135 | Queue | ReadError | See child or caller |  | selected === null |
| 150 | Queue | input | {`Select ${isSupplier ? r.company_name : r.hospital_name}`} | type "checkbox" · onChange {() =&gt; toggleChecked(r.id)} · checked {checked.includes(r.id)} | bulkAllowed |
| 158 | Queue | button | See child or caller | type "button" · onClick {() =&gt; openReview(r.id)} | else rows.length === 0 |
| 180 | Queue | Pagination | See child or caller | onPage {setPage} | else rows.length === 0 |
| 187 | Queue | button | Back to queue | type "button" · onClick {closeReview} | selected !== null |
| 201 | RejectDialog | Dialog | {`Reject ${subject}?`} |  |  |
| 203 | RejectDialog | AreaField | "Reason" · "reason" · "reject" | onChange {(e) =&gt; setReason(e.target.value)} |  |
| 205 | RejectDialog | button | Cancel | type "button" · onClick {onClose} |  |
| 206 | RejectDialog | button | {busy ? 'Rejecting…' : 'Reject'} | type "button" · onClick {() =&gt; onConfirm(reason.trim())} · disabled {busy &#124;&#124; reason.trim().length &lt; 5 &#124;&#124; reason.trim().length &gt; 500} |  |
| 234 | SupplierReview | ReadError | See child or caller |  | failure |
| 264 | SupplierReview | FileLink | See child or caller |  | else d.documents.length === 0 |
| 290 | SupplierReview | FileLink | View cheque |  |  |
| 315 | SupplierReview | button | Start verification | type "button" · onClick {() =&gt; act('start-verification', undefined, 'Verification started')} · disabled {busy} | st === 'pending' |
| 330 | SupplierReview | label | See child or caller |  | st === 'under_verification' |
| 331 | SupplierReview | input | See child or caller | type "checkbox" · onChange {(e) =&gt; setChecklist((x) =&gt; ({ ...x, [c.key]: e.target.checked }))} · checked {Boolean(checklist[c.key])} | st === 'under_verification' |
| 342 | SupplierReview | button | Reject | type "button" · onClick {() =&gt; setRejecting(true)} · disabled {busy} | st === 'under_verification' |
| 343 | SupplierReview | button | Verify supplier | type "button" · onClick {() =&gt; act('verify', { checklist }, 'Supplier verified')} · disabled {busy &#124;&#124; done &lt; d.required_checks.length} | st === 'under_verification' |
| 358 | SupplierReview | RejectDialog | See child or caller |  |  |
| 383 | HospitalReview | ReadError | See child or caller |  | failure |
| 407 | HospitalReview | FileLink | See child or caller |  | evidence |
| 419 | HospitalReview | FileLink | See child or caller |  | evidence.authorization_url |
| 472 | HospitalReview | form | See child or caller | onSubmit {(event) =&gt; { event.preventDefault(); const fields = new FormData(event.currentTarget); | evidence |
| 482 | HospitalReview | label | See child or caller |  | evidence |
| 483 | HospitalReview | input | {c.key} | type "checkbox" · required true | evidence |
| 490 | HospitalReview | label | See child or caller |  | evidence |
| 492 | HospitalReview | select | "source" |  | evidence |
| 493 | HospitalReview | option | Official registry |  | evidence |
| 494 | HospitalReview | option | Issuing authority |  | evidence |
| 497 | HospitalReview | label | See child or caller |  | evidence |
| 499 | HospitalReview | input | "reference" | required true · maxLength {500} | evidence |
| 503 | HospitalReview | button | Reject | type "button" · onClick {() =&gt; setRejecting(true)} · disabled {busy} | evidence |
| 504 | HospitalReview | button | Verify hospital | type "submit" · disabled {busy} | evidence |
| 511 | HospitalReview | button | Reject | type "button" · onClick {() =&gt; setRejecting(true)} · disabled {busy} | else evidence |
| 529 | HospitalReview | RejectDialog | See child or caller |  |  |

## pages/HospitalDashboard.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 25 | HospitalDashboard | ReadError | See child or caller |  | profile.failure |
| 43 | HospitalDashboard | ReadError | See child or caller |  |  |
| 44 | HospitalDashboard | ReadError | See child or caller |  |  |
| 46 | HospitalDashboard | Link | Checkout | to "/hospital/cart" | cartSlot && isBuyer && hasCartItems |
| 49 | HospitalDashboard | Link | See child or caller | to {to} |  |
| 56 | HospitalDashboard | Link | All RFQs | to "/hospital/rfqs" |  |
| 56 | HospitalDashboard | Link | All Orders | to "/hospital/orders" |  |
| 61 | HospitalDashboard | Link | Review RFQs | to "/hospital/rfqs" |  |
| 62 | HospitalDashboard | Link | View orders | to "/hospital/orders" |  |
| 63 | HospitalDashboard | Link | View offers | to "/hospital/negotiations" | isBuyer |
| 71 | HospitalDashboard | Link | Proceed to Checkout | to "/hospital/cart" | hasCartItems |
| 72 | HospitalDashboard | Link | Browse marketplace | to "/marketplace" | else hasCartItems |
| 76 | HospitalDashboard | Link | Saved Favorites | to "/hospital/favorites" |  |
| 77 | HospitalDashboard | Link | Service Tickets | to "/hospital/service" |  |
| 78 | HospitalDashboard | Link | Warranty Registry | to "/hospital/warranty" |  |
| 79 | HospitalDashboard | Link | New RFQ | to "/hospital/rfqs/new" | isBuyer |

## pages/Landing.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 129 | FaqGroup | summary | {question} |  |  |
| 148 | LandingSections | Link | See child or caller | to {`/marketplace?category=${slug}`} |  |
| 173 | LandingSections | Link | {user ? 'Open your workspace' : 'Register your hospital'} | to {hospitalAction} |  |
| 216 | LandingSections | Link | {user ? 'Open your workspace' : 'Apply as a supplier'} | to {supplierAction} |  |
| 261 | LandingSections | Link | Register your hospital | to {hospitalAction} | !user |
| 262 | LandingSections | Link | Apply as a supplier | to {supplierAction} | !user |

## pages/Login.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 42 | Login | ValidatedForm | See child or caller | onSubmit {submit} |  |
| 49 | Login | TextField | "Work Email" · "email" · "email" | type "email" |  |
| 58 | Login | TextField | "Password" · "password" · "current_password" | type "password" |  |
| 67 | Login | button | {busy ? 'Signing in…' : 'Sign in'} | type "submit" · disabled {busy} |  |
| 73 | Login | Link | Forgot password? | to "/forgot-password" |  |
| 74 | Login | Link | Register organization → | to "/register" |  |

## pages/Marketplace.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 67 | Marketplace | ReadError | See child or caller |  |  |
| 70 | Marketplace | label | All categories |  |  |
| 70 | Marketplace | input | "market-category" | type "radio" · onChange {() =&gt; set('category', '')} · checked {!category} |  |
| 72 | Marketplace | label | All {group.name.toLowerCase()} |  |  |
| 72 | Marketplace | input | "market-category" | type "radio" · onChange {() =&gt; set('category', group.slug)} · checked {category === group.slug} |  |
| 74 | Marketplace | label | {item.name} |  |  |
| 75 | Marketplace | input | "market-category" | type "radio" · onChange {() =&gt; set('category', item.slug)} · checked {category === item.slug} |  |
| 82 | Marketplace | label | Any supplier |  |  |
| 82 | Marketplace | input | "market-supplier" | type "radio" · onChange {() =&gt; set('supplier_type', '')} · checked {!supplierType} |  |
| 83 | Marketplace | label | {label(type)} |  |  |
| 83 | Marketplace | input | "market-supplier" | type "radio" · onChange {() =&gt; set('supplier_type', type)} · checked {supplierType === type} |  |
| 87 | Marketplace | TextField | "Min price" · "min_price" · "filter" | onChange {(e) =&gt; set('min_price', e.target.value)} |  |
| 88 | Marketplace | TextField | "Max price" · "max_price" · "filter" | onChange {(e) =&gt; set('max_price', e.target.value)} |  |
| 90 | Marketplace | label | Open to price negotiation |  |  |
| 91 | Marketplace | input | See child or caller | type "checkbox" · onChange {event =&gt; set('negotiable', event.target.checked ? '1' : '')} · checked {params.get('negotiable') === '1'} |  |
| 94 | Marketplace | button | Clear filters | type "button" · onClick {clearFilters} | active.length &gt; 0 |
| 106 | Marketplace | ValidatedForm | See child or caller | onSubmit {(e) =&gt; { e.preventDefault(); set('q', q.trim()); }} |  |
| 108 | Marketplace | TextField | "Search" · "Bed, monitor, model…" · "q" · "q" | type "search" · onChange {(e) =&gt; setQ(e.target.value)} |  |
| 110 | Marketplace | button | See child or caller | type "submit" |  |
| 115 | Marketplace | SelectField | "Sort by" · "sort" · "sort" | onChange {(e) =&gt; set('sort', e.target.value)} |  |
| 116 | Marketplace | option | Newest |  |  |
| 116 | Marketplace | option | Price, low to high |  |  |
| 116 | Marketplace | option | Price, high to low |  |  |
| 116 | Marketplace | option | Name |  |  |
| 118 | Marketplace | button | Filters {active.length ? ' (' + active.length + ')' : ''} | type "button" · onClick {() =&gt; setOpen(true)} | compact |
| 121 | Marketplace | button | {'Remove filter: ' + caption} · {caption} | type "button" · onClick {() =&gt; set(key, '')} | active.length &gt; 0 |
| 123 | Marketplace | button | Clear filters | type "button" · onClick {clearFilters} | active.length &gt; 0 |
| 127 | Marketplace | Dialog | "Filters" · {filters} |  | compact |
| 129 | Marketplace | button | View results | type "button" · onClick {() =&gt; setOpen(false)} | compact |
| 135 | Marketplace | ReadError | See child or caller |  |  |
| 136 | Marketplace | ReadError | See child or caller |  |  |
| 139 | Marketplace | Empty | "No products match these filters" · Try a broader search, or send an RFQ and let suppliers come to you. |  | result && result.products.length === 0 |
| 139 | Marketplace | button | Clear filters | type "button" · onClick {() =&gt; { setQ(''); setParams({}); }} | result && result.products.length === 0 |
| 148 | Marketplace | Link | See child or caller | to {`/products/${p.slug}`} | result && result.products.length &gt; 0 |
| 165 | Marketplace | FavoriteButton | {p.name} |  | user?.type === 'hospital_user' |
| 169 | Marketplace | Pagination | See child or caller | onPage {(p) =&gt; set('page', p &gt; 1 ? String(p) : '')} | result && result.products.length &gt; 0 |
| 172 | Marketplace | Link | Send an RFQ | to "/hospital/rfqs/new" |  |

## pages/PasswordReset.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 39 | ForgotPassword | button | try again | onClick {() =&gt; setSent(false)} |  |
| 40 | ForgotPassword | Link | Back to sign in | to "/login" |  |
| 46 | ForgotPassword | ValidatedForm | See child or caller | onSubmit {submit} |  |
| 48 | ForgotPassword | TextField | "Email" · "email" · "email" | type "email" · onChange {(e) =&gt; setEmail(e.target.value)} |  |
| 49 | ForgotPassword | button | {busy ? 'Sending…' : 'Send reset link'} | disabled {busy &#124;&#124; !email.trim()} |  |
| 50 | ForgotPassword | Link | Back to sign in | to "/login" |  |
| 68 | ResetPassword | Link | Send a new link | to "/forgot-password" |  |
| 86 | ResetPassword | ValidatedForm | See child or caller | onSubmit {submit} |  |
| 87 | ResetPassword | Link | Send a new link | to "/forgot-password" | error && error.includes('expired') |
| 88 | ResetPassword | TextField | "New password" · "password" · "new_password" | type "password" · onChange {(e) =&gt; setPw(e.target.value)} |  |
| 89 | ResetPassword | TextField | "Type it again" · "confirm" · "confirm" | type "password" · onChange {(e) =&gt; setAgain(e.target.value)} |  |
| 90 | ResetPassword | button | {busy ? 'Saving…' : 'Save new password'} | disabled {busy &#124;&#124; !pw} |  |

## pages/ProductPage.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 33 | ProductPage | ReadError | See child or caller |  |  |
| 70 | ProductPage | Link | ← Back to Marketplace | to "/marketplace" |  |
| 73 | ProductPage | Link | Compare | to {`/hospital/compare?ids=${p.id}`} | Boolean(p.comparable) |
| 74 | ProductPage | Link | Discuss transport | to "/hospital/transport/new" | isBuyer && !qtyInvalid |
| 76 | ProductPage | FavoriteButton | {p.name} |  | user?.type === 'hospital_user' |
| 80 | ProductPage | ReadError | See child or caller |  |  |
| 90 | ProductPage | button | {`Photo ${i + 1}`} | type "button" · onClick {() =&gt; setImg(i)} | images.length &gt; 1 |
| 108 | ProductPage | Link | Marketplace | to "/marketplace" |  |
| 108 | ProductPage | Link | {p.category_name} | to {`/marketplace?category=${p.category_slug}`} |  |
| 144 | ProductPage | Link | Sign in | to "/login" | !user |
| 144 | ProductPage | Link | register your hospital | to "/register/hospital" | !user |
| 149 | ProductPage | label | Quantity |  | isBuyer |
| 150 | ProductPage | input | {qty} | type "number" · onChange {(e) =&gt; setQty(e.target.value)} · min {minQty} · max {100000} | isBuyer |
| 173 | ProductPage | button | Add to cart | type "button" · onClick {addToCart} · disabled {busy &#124;&#124; out} | isBuyer |
| 175 | ProductPage | button | Make an offer | type "button" · onClick {() =&gt; { if (qtyInvalid) { setProblem(`Quantity must be a whole number between ${minQty} and 100,000 · disabled {out} | p.negotiable |
| 187 | ProductPage | Link | Request a quote | to {`/hospital/rfqs/new?product=${p.id}&category=${p.category_id}&name=${encodeURIComponent(p.name)}&qty=${q}`} · onClick {(e) =&gt; { if (qtyInvalid) { e.preventDefault(); setProblem(`Quantity must be a whole number between ${ | isBuyer |
| 247 | ProductPage | a | {label(d.document_type)} | href {d.file_url} | p.documents.length &gt; 0 |
| 258 | ProductPage | Dialog | "Make an offer" |  |  |
| 259 | ProductPage | ValidatedForm | See child or caller | onSubmit {negotiate} |  |
| 262 | ProductPage | TextField | "Your price per unit (before GST)" · "offer_amount" · "initial" | onChange {(e) =&gt; setOffer({ ...offer, amount: e.target.value })} |  |
| 263 | ProductPage | AreaField | "Note to the supplier" · "note" · "note" | onChange {(e) =&gt; setOffer({ ...offer, note: e.target.value })} · optional true |  |
| 265 | ProductPage | button | Cancel | type "button" · onClick {() =&gt; setOfferOpen(false)} |  |
| 266 | ProductPage | button | Send offer | type "submit" · disabled {busy} |  |

## pages/RegisterHospital.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 134 | RegisterHospital | TextField | {label} |  |  |
| 159 | RegisterHospital | button | See child or caller | type "button" · onClick {() =&gt; goTo(s.id)} |  |
| 178 | RegisterHospital | ValidatedForm | See child or caller | onSubmit {submit} |  |
| 191 | RegisterHospital | Field helper | 'Hospital name' | 'hospital_name' | step === 'hospital' |
| 193 | RegisterHospital | SelectField | "Hospital type" |  | step === 'hospital' |
| 194 | RegisterHospital | option | Private |  | step === 'hospital' |
| 195 | RegisterHospital | option | Government |  | step === 'hospital' |
| 196 | RegisterHospital | option | Trust |  | step === 'hospital' |
| 197 | RegisterHospital | option | Clinic |  | step === 'hospital' |
| 198 | RegisterHospital | option | Nursing home |  | step === 'hospital' |
| 200 | RegisterHospital | Field helper | 'Hospital registration number or hospital ID' | 'registration_number' | step === 'hospital' |
| 201 | RegisterHospital | Field helper | 'Phone' | 'phone' | step === 'hospital' |
| 202 | RegisterHospital | Field helper | 'Hospital email' | 'email' | step === 'hospital' |
| 204 | RegisterHospital | Field helper | 'Website' | 'website' | step === 'hospital' |
| 207 | RegisterHospital | Field helper | 'Registered address' | 'registered_address' | step === 'hospital' |
| 209 | RegisterHospital | Field helper | 'City' | 'city' | step === 'hospital' |
| 211 | RegisterHospital | Field helper | 'State' | 'state' | step === 'hospital' |
| 212 | RegisterHospital | Field helper | 'Pincode' | 'pincode' | step === 'hospital' |
| 222 | RegisterHospital | Field helper | 'Name' | 'contact_person_name' | step === 'contact' |
| 223 | RegisterHospital | Field helper | 'Designation' | 'contact_person_designation' | step === 'contact' |
| 224 | RegisterHospital | Field helper | 'Mobile' | 'contact_person_mobile' | step === 'contact' |
| 225 | RegisterHospital | Field helper | 'Email' | 'contact_person_email' | step === 'contact' |
| 231 | RegisterHospital | Field helper | 'Your full name' | 'full_name' | step === 'account' |
| 232 | RegisterHospital | Field helper | 'Your email' | 'user_email' | step === 'account' |
| 233 | RegisterHospital | Field helper | 'Your mobile' | 'user_mobile' | step === 'account' |
| 234 | RegisterHospital | Field helper | 'Password' | 'password' | step === 'account' |
| 236 | RegisterHospital | CheckField | I accept the {terms ? &lt;a href={terms.document_url} target="_blank" rel="noreferrer"&gt;Terms &amp; Conditions (version {terms.version})&lt;/a&gt; : 'Terms & Conditions'} | checked {values.terms_accepted} | step === 'account' |
| 237 | RegisterHospital | a | Terms &amp; Conditions (version {terms.version} ) | href {terms.document_url} | terms |
| 246 | RegisterHospital | button | Back | type "button" · onClick {() =&gt; setStep(STEPS[idx - 1].id)} · disabled {busy} | idx &gt; 0 |
| 257 | RegisterHospital | button | Continue | type "button" · onClick {next} | step !== 'account' |
| 261 | RegisterHospital | button | {busy ? 'Creating account…' : 'Create account'} | type "submit" · disabled {busy} | else step !== 'account' |
| 271 | RegisterHospital | Link | Sign in | to "/login" |  |

## pages/RegisterSupplier.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 172 | RegisterSupplier | TextField | {label} |  |  |
| 192 | RegisterSupplier | ValidatedForm | See child or caller | onSubmit {submit} |  |
| 193 | RegisterSupplier | Wizard | "Apply as a supplier" |  |  |
| 212 | RegisterSupplier | Field helper | 'Company name' | 'company_name' | step === 'company' |
| 213 | RegisterSupplier | SelectField | "Supplier type" |  | step === 'company' |
| 214 | RegisterSupplier | option | Manufacturer |  | step === 'company' |
| 215 | RegisterSupplier | option | Brand owner or OEM |  | step === 'company' |
| 216 | RegisterSupplier | option | Authorised dealer |  | step === 'company' |
| 217 | RegisterSupplier | option | Distributor |  | step === 'company' |
| 220 | RegisterSupplier | Field helper | 'PAN' | 'pan' | step === 'company' |
| 223 | RegisterSupplier | Field helper | 'GSTIN' | 'gstin' | step === 'company' |
| 225 | RegisterSupplier | Field helper | 'Phone' | 'phone' | step === 'company' |
| 226 | RegisterSupplier | Field helper | 'Company email' | 'email' | step === 'company' |
| 227 | RegisterSupplier | Field helper | 'Website' | 'website' | step === 'company' |
| 229 | RegisterSupplier | SelectField | "Business proof" |  | step === 'company' |
| 230 | RegisterSupplier | option | Udyam (MSME) registration |  | step === 'company' |
| 231 | RegisterSupplier | option | Certificate of Incorporation |  | step === 'company' |
| 232 | RegisterSupplier | option | Shop and Establishment |  | step === 'company' |
| 233 | RegisterSupplier | option | Trade licence |  | step === 'company' |
| 235 | RegisterSupplier | Field helper | 'Business proof number' | 'business_proof_number' | step === 'company' |
| 241 | RegisterSupplier | Field helper | 'Registered address' | 'registered_address' | step === 'company' |
| 244 | RegisterSupplier | Field helper | 'City' | 'city' | step === 'company' |
| 245 | RegisterSupplier | Field helper | 'State' | 'state' | step === 'company' |
| 246 | RegisterSupplier | Field helper | 'Pincode' | 'pincode' | step === 'company' |
| 259 | RegisterSupplier | CheckField | We manufacture in our own factory | checked {values.has_own_factory} | !dealer |
| 262 | RegisterSupplier | Field helper | 'Factory address' | 'factory_address' | values.has_own_factory |
| 263 | RegisterSupplier | Field helper | 'Trademark number' | 'trademark_number' | values.has_own_factory |
| 285 | RegisterSupplier | label | See child or caller |  | else categories.length === 0 |
| 286 | RegisterSupplier | input | See child or caller | type "checkbox" · onChange {() =&gt; togglePick(c.id)} · checked {picked.includes(c.id)} | else categories.length === 0 |
| 306 | RegisterSupplier | Field helper | 'Brands you sell' | 'brands' | step === 'offer' |
| 307 | RegisterSupplier | Field helper | 'States where you provide service' | 'states' | step === 'offer' |
| 310 | RegisterSupplier | AreaField | "Service capability" | optional true | step === 'offer' |
| 321 | RegisterSupplier | Field helper | 'Account holder name' | 'account_holder_name' | step === 'bank' |
| 322 | RegisterSupplier | Field helper | 'Account number' | 'account_number' | step === 'bank' |
| 324 | RegisterSupplier | Field helper | 'IFSC' | 'ifsc' | step === 'bank' |
| 326 | RegisterSupplier | FileField | "Cancelled cheque" | onChange {(url) =&gt; bind('cancelled_cheque_url').onChange({ target: { value: url } })} | step === 'bank' |
| 341 | RegisterSupplier | FileField | {`${d.label}${d.optional ? ' (optional)' : ''}`} | onChange {(url) =&gt; { setDocUrls(u =&gt; ({ ...u, [d.type]: url })); setErrors(old =&gt; ({ ...old, documents: undefined })); }} | step === 'bank' |
| 359 | RegisterSupplier | Field helper | 'Your full name' | 'full_name' | step === 'account' |
| 360 | RegisterSupplier | Field helper | 'Your email' | 'user_email' | step === 'account' |
| 361 | RegisterSupplier | Field helper | 'Your mobile' | 'user_mobile' | step === 'account' |
| 362 | RegisterSupplier | Field helper | 'Password' | 'password' | step === 'account' |
| 366 | RegisterSupplier | CheckField | I accept the {terms ? &lt;a href={terms.document_url} target="_blank" rel="noreferrer"&gt;Terms &amp; Conditions (version {terms.version})&lt;/a&gt; : 'Terms & Conditions'} | checked {values.terms_accepted} | step === 'account' |
| 367 | RegisterSupplier | a | Terms &amp; Conditions (version {terms.version} ) | href {terms.document_url} | terms |
| 374 | RegisterSupplier | Link | Sign in | to "/login" |  |

## pages/Registration.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 19 | Registration | Link | See child or caller | to {option.to} |  |
| 28 | Registration | Link | Already registered? Sign in | to "/login" |  |
| 29 | Registration | Link | Cancel | to "/" |  |

## pages/SupplierDashboard.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 74 | SupplierVerification | ReadError | See child or caller |  | profile.failure |
| 83 | SupplierVerification | ReadError | See child or caller |  |  |
| 84 | SupplierVerification | ReadError | See child or caller |  |  |
| 110 | SupplierVerification | FileLink | See child or caller |  | else data.documents.length === 0 |
| 125 | SupplierVerification | label | Document type |  |  |
| 126 | SupplierVerification | select | {DOCUMENT_TYPES.map((type) =&gt; ( &lt;option key={type} value={type}&gt;{label(type)}&lt;/option&gt; ))} | onChange {(e) =&gt; setDocumentType(e.target.value)} · disabled {busy} |  |
| 134 | SupplierVerification | option | {label(type)} |  |  |
| 139 | SupplierVerification | label | Expiry date (optional) |  |  |
| 140 | SupplierVerification | input | {expiry} | type "date" · onChange {event =&gt; setExpiry(event.target.value)} · disabled {busy} |  |
| 143 | SupplierVerification | label | Upload verification document |  |  |
| 144 | SupplierVerification | input | "sd-doc-file" | type "file" · onChange {addDocument} · disabled {busy} |  |
| 156 | SupplierVerification | Link | Security &amp; Account | to "/account" |  |
| 158 | SupplierVerification | button | Resubmit for Review | type "button" · onClick {reapply} · disabled {busy} | status === 'rejected' && !suspended |
| 176 | SupplierDashboard | ReadError | See child or caller |  | profile.failure |
| 215 | SupplierOverview | label | See child or caller |  |  |
| 216 | SupplierOverview | input | "Search recent activity" | type "search" · onChange {event =&gt; { setSearch(event.target.value); setPage(1); }} |  |
| 225 | SupplierOverview | ReadError | See child or caller |  |  |
| 227 | SupplierOverview | Link | See child or caller | to {to} |  |
| 234 | SupplierOverview | Link | All RFQs | to "/supplier/rfqs" |  |
| 234 | SupplierOverview | Link | All Orders | to "/supplier/orders" |  |
| 237 | SupplierOverview | ReadError | See child or caller |  |  |
| 245 | SupplierOverview | Link | {row.action} | to {row.to} | matches.length &gt; 0 |
| 248 | SupplierOverview | Pagination | See child or caller | onPage {setPage} | matches.length &gt; 0 |

## pages/VerifyEmail.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 41 | VerifyEmail | Link | {user ? 'Open your workspace' : 'Sign in'} | to {user ? homeFor(user) : '/login'} |  |
| 49 | VerifyEmail | Link | {user ? 'Go to your workspace to ask for a new link' : 'Sign in to ask for a new link'} | to {user ? homeFor(user) : '/login'} |  |

## pages/admin/Admin.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 22 | OverviewMetric | Link | {detail && &lt;span className="admin-home__metric-detail"&gt;{detail}&lt;/span&gt;} | to {to} |  |
| 35 | AdminHome | ReadError | See child or caller |  |  |
| 58 | AdminHome | ReadError | See child or caller |  | failure |
| 79 | AdminHome | Link | Audit Trail → | to "/admin/audit-logs" | role === 'super_admin' |
| 92 | AdminHome | Link | {action &#124;&#124; 'Inspect Queue'} | to {to} | queues.length |
| 98 | AdminHome | Pagination | "Priority queues pagination" | onPage {setPage} | queues.length |
| 100 | AdminHome | Empty | "No queue data available" |  | else queues.length |
| 152 | ProductApproval | button | {t} | type "button" · onClick {() =&gt; { setStatus(v); setPage(1); setSel(null); }} |  |
| 165 | ProductApproval | input | "Search products" · "Search product, model, supplier or brand" | type "search" · onChange {(e) =&gt; setSearch(e.target.value)} |  |
| 192 | ProductApproval | ReadError | See child or caller |  | failure |
| 196 | ProductApproval | Empty | "Nothing here" |  | data && data.products.length === 0 |
| 216 | ProductApproval | input | {`Select ${p.name}`} | type "checkbox" · onChange {() =&gt; toggleChecked(p.id)} · checked {checked.includes(p.id)} | bulkAllowed |
| 226 | ProductApproval | button | See child or caller | type "button" · onClick {() =&gt; setSel(p.id)} | data && data.products.length &gt; 0 |
| 245 | ProductApproval | button | {status === 'pending_approval' ? 'Review' : 'View'} | type "button" · onClick {() =&gt; setSel(p.id)} | data && data.products.length &gt; 0 |
| 259 | ProductApproval | Pagination | See child or caller | onPage {(p) =&gt; { setPage(p); setSel(null); }} | data && data.products.length &gt; 0 |
| 280 | ProductReview | ReadError | See child or caller |  |  |
| 291 | ProductReview | ReadError | See child or caller |  | failure |
| 295 | ProductReview | a | See child or caller | href {i.image_url} | data.images.length &gt; 0 |
| 317 | ProductReview | a | {label(d.document_type)} | href {d.file_url} | data.documents.length &gt; 0 |
| 325 | ProductReview | button | Approve | type "button" · onClick {() =&gt; api(`/admin/products/${id}/approve`, { method: 'POST' }).then(() =&gt; { toast('Product approved'); onDone(); }).catch((e | p.status === 'pending_approval' |
| 332 | ProductReview | button | Send back | type "button" · onClick {() =&gt; setReject(true)} | p.status === 'pending_approval' |
| 335 | ProductReview | ReasonDialog | "Send back to the supplier" | onSubmit {(r) =&gt; api(`/admin/products/${id}/reject`, { method: 'POST', body: { reason: r } }).then(() =&gt; { toast('Sent back'); onDone( |  |
| 364 | ManualOrders | button | {t} | type "button" · onClick {() =&gt; { setStatus(v); setPage(1); }} |  |
| 367 | ManualOrders | button | Create Custom Order | type "button" · onClick {() =&gt; setCustom(true)} |  |
| 371 | ManualOrders | ReadError | See child or caller |  |  |
| 373 | ManualOrders | Empty | "No requests" · Requests appear when a cart or an accepted quotation is above the online limit. |  | data && data.requests.length === 0 |
| 406 | ManualOrders | button | Mark contacted | type "button" · onClick {() =&gt; mark(r, 'contacted')} | r.status === 'new' |
| 407 | ManualOrders | button | Convert | type "button" · onClick {() =&gt; setConvert(r)} | ['new', 'contacted'].includes(r.status) |
| 408 | ManualOrders | button | Close | type "button" · onClick {() =&gt; mark(r, 'closed')} | ['new', 'contacted'].includes(r.status) |
| 411 | ManualOrders | Link | Open order | to {`/admin/orders/${r.converted_order_id}`} | r.converted_order_id |
| 420 | ManualOrders | Pagination | See child or caller | onPage {setPage} | data && data.requests.length &gt; 0 |
| 424 | ManualOrders | ConvertDialog | See child or caller |  |  |
| 454 | ConvertDialog | Dialog | "Create the order" |  |  |
| 455 | ConvertDialog | ValidatedForm | See child or caller | onSubmit {go} |  |
| 462 | ConvertDialog | TextField | {`Freight for ${name &#124;&#124; 'supplier'} (₹)`} · {`freight-${id}`} · "charge" | onChange {(event) =&gt; setSupplierFreight({ ...supplierFreight, [id]: event.target.value })} · required true | multiSupplier |
| 465 | ConvertDialog | TextField | "Freight (₹)" · "freight" · "charge" | onChange {(e) =&gt; setF({ ...f, freight: e.target.value })} | else multiSupplier |
| 466 | ConvertDialog | TextField | "Installation (₹)" · "installation" · "charge" | onChange {(e) =&gt; setF({ ...f, installation: e.target.value })} | !rfq |
| 467 | ConvertDialog | TextField | "Service (₹)" · "service" · "charge" | onChange {(e) =&gt; setF({ ...f, service: e.target.value })} | !rfq |
| 470 | ConvertDialog | TextField | "Payment terms" · "payment_terms" · "payment_terms" | onChange {(e) =&gt; setF({ ...f, payment_terms: e.target.value })} · optional true | !rfq |
| 471 | ConvertDialog | button | Back | type "button" · onClick {onClose} |  |
| 471 | ConvertDialog | button | Create order | disabled {busy &#124;&#124; outcome.held} |  |
| 499 | CustomOrder | Dialog | "Create an order" |  |  |
| 500 | CustomOrder | ValidatedForm | See child or caller | onSubmit {go} |  |
| 503 | CustomOrder | ReadError | See child or caller |  |  |
| 504 | CustomOrder | ReadError | See child or caller |  |  |
| 508 | CustomOrder | SelectField | "Hospital" · {h.hospitals.map((x) =&gt; &lt;option key={x.id} value={x.id}&gt;{x.hospital_name}, {x.city}&lt;/option&gt;)} · "hospital_id" · "id" | onChange {set('hospital_id')} | else !h &#124;&#124; !s |
| 508 | CustomOrder | option | Choose |  | else !h &#124;&#124; !s |
| 508 | CustomOrder | option | {x.hospital_name} , {x.city} |  | else !h &#124;&#124; !s |
| 509 | CustomOrder | SelectField | "Supplier" · {s.suppliers.map((x) =&gt; &lt;option key={x.id} value={x.id}&gt;{x.company_name}, {x.city}&lt;/option&gt;)} · "supplier_id" · "id" | onChange {set('supplier_id')} | else !h &#124;&#124; !s |
| 509 | CustomOrder | option | Choose |  | else !h &#124;&#124; !s |
| 509 | CustomOrder | option | {x.company_name} , {x.city} |  | else !h &#124;&#124; !s |
| 514 | CustomOrder | button | Add an item | type "button" · onClick {() =&gt; setItems([...items, blankItem()])} | else !h &#124;&#124; !s |
| 519 | CustomOrder | TextField | "Item" · {`items.${idx}.item_name`} · "item_name" | onChange {(e) =&gt; setItem(it.key, 'item_name', e.target.value)} | else !h &#124;&#124; !s |
| 521 | CustomOrder | TextField | "Quantity" · {`items.${idx}.quantity`} · "quantity" | onChange {(e) =&gt; setItem(it.key, 'quantity', e.target.value)} | else !h &#124;&#124; !s |
| 522 | CustomOrder | TextField | "Unit price (₹)" · {`items.${idx}.unit_price`} · "unit_price" | onChange {(e) =&gt; setItem(it.key, 'unit_price', e.target.value)} | else !h &#124;&#124; !s |
| 523 | CustomOrder | TextField | "GST (%)" · {`items.${idx}.gst_rate`} · "gst_rate" | onChange {(e) =&gt; setItem(it.key, 'gst_rate', e.target.value)} | else !h &#124;&#124; !s |
| 524 | CustomOrder | SelectField | "Dispatch time (days)" · {Array.from({ length: 13 }, (_, i) =&gt; i + 3).map((day) =&gt; &lt;option key={day} value={day}&gt;{day} days&lt;/option&gt;)} · {`items.${idx}.dispatch_days`} · "dispatch_days" | onChange {(e) =&gt; setItem(it.key, 'dispatch_days', e.target.value)} | else !h &#124;&#124; !s |
| 525 | CustomOrder | option | {day} days |  | else !h &#124;&#124; !s |
| 527 | CustomOrder | TextField | "Warranty (months)" · {`items.${idx}.warranty_months`} · "months" | onChange {(e) =&gt; setItem(it.key, 'warranty_months', e.target.value)} | else !h &#124;&#124; !s |
| 529 | CustomOrder | button | Remove | type "button" · onClick {() =&gt; setItems(items.filter((x) =&gt; x.key !== it.key))} | items.length &gt; 1 |
| 535 | CustomOrder | TextField | "Delivery address" · "delivery_address" · "delivery_address" | onChange {set('delivery_address')} | else !h &#124;&#124; !s |
| 537 | CustomOrder | TextField | "City" · "delivery_city" · "delivery_city" | onChange {set('delivery_city')} | else !h &#124;&#124; !s |
| 538 | CustomOrder | TextField | "State" · "delivery_state" · "delivery_state" | onChange {set('delivery_state')} | else !h &#124;&#124; !s |
| 539 | CustomOrder | TextField | "Pincode" · "delivery_pincode" · "delivery_pincode" | onChange {set('delivery_pincode')} | else !h &#124;&#124; !s |
| 542 | CustomOrder | TextField | "Freight (₹)" · "freight" · "charge" | onChange {set('freight')} | else !h &#124;&#124; !s |
| 543 | CustomOrder | TextField | "Installation (₹)" · "installation" · "charge" | onChange {set('installation')} | else !h &#124;&#124; !s |
| 544 | CustomOrder | TextField | "Service (₹)" · "service" · "charge" | onChange {set('service')} | else !h &#124;&#124; !s |
| 546 | CustomOrder | label | See child or caller |  | else !h &#124;&#124; !s |
| 546 | CustomOrder | input | See child or caller | type "checkbox" · onChange {(e) =&gt; setF({ ...f, installation_required: e.target.checked })} · checked {f.installation_required} | else !h &#124;&#124; !s |
| 550 | CustomOrder | button | Back | type "button" · onClick {onClose} |  |
| 550 | CustomOrder | button | Create order | disabled {busy &#124;&#124; outcome.held &#124;&#124; !h &#124;&#124; !s} |  |
| 583 | Payouts | button | {t} | onClick {() =&gt; { setStatus(v); setPage(1); }} |  |
| 588 | Payouts | ReadError | See child or caller |  |  |
| 590 | Payouts | Empty | "Nothing here" |  | data && data.payouts.length === 0 |
| 609 | Payouts | Link | {p.order_number} | to {`/admin/orders/${p.order_id}`} | data && data.payouts.length &gt; 0 |
| 627 | Payouts | button | Instalments | type "button" · onClick {() =&gt; setManageId(p.id)} | p.dispatch_payout_policy |
| 629 | Payouts | button | Release | type "button" · onClick {() =&gt; { setSel(p); setRef(''); setErr(''); }} | p.status === 'eligible' |
| 637 | Payouts | Pagination | See child or caller | onPage {setPage} | data && data.payouts.length &gt; 0 |
| 641 | Payouts | Dialog | "Release payout" |  |  |
| 642 | Payouts | ValidatedForm | {outcome.notice} | onSubmit {release} |  |
| 645 | Payouts | TextField | "Bank reference (UTR)" · "bank_reference" · "bank_reference" | onChange {(e) =&gt; setRef(e.target.value)} |  |
| 646 | Payouts | button | Back | type "button" · onClick {() =&gt; setSel(null)} |  |
| 646 | Payouts | button | Mark as released | disabled {outcome.held} |  |
| 649 | Payouts | DispatchPayoutDialog | See child or caller |  | manageId |
| 675 | DispatchPayoutDialog | Dialog | {`Payout for ${payout.order_number}`} |  |  |
| 680 | DispatchPayoutDialog | FileLink | Review dispatch evidence |  | payout.dispatch_evidence_url |
| 681 | DispatchPayoutDialog | form | See child or caller | onSubmit {(event) =&gt; { event.preventDefault(); save('verify-dispatch', { note }); }} | !payout.dispatch_verified_at && payout.dispatch_evidence_url |
| 685 | DispatchPayoutDialog | TextField | "Dispatch verification note" | onChange {(event) =&gt; setNote(event.target.value)} · required true | !payout.dispatch_verified_at && payout.dispatch_evidence_url |
| 686 | DispatchPayoutDialog | button | Verify dispatch | type "submit" · disabled {busy &#124;&#124; outcome.held} | !payout.dispatch_verified_at && payout.dispatch_evidence_url |
| 695 | DispatchPayoutDialog | TextField | "Bank reference" | onChange {(event) =&gt; setReferences({ ...references, [line.id]: event.target.value })} | authorized &#124;&#124; line.submitted_at |
| 698 | DispatchPayoutDialog | button | {line.submitted_at ? 'Confirm bank credit' : 'Record submitted bank transfer'} | type "button" · onClick {() =&gt; save( `instalments/${line.instalment_no}/record`, { bank_reference: reference, credited: Boolean(line · disabled {busy &#124;&#124; outcome.held &#124;&#124; !reference.trim()} | authorized &#124;&#124; line.submitted_at |
| 716 | QualityCaseEvidence | FileLink | Open private evidence |  | dispute.quality_evidence_url |
| 721 | QualityCaseEvidence | summary | Purchased specifications |  | dispute.quality_order_item_id |
| 726 | QualityCaseEvidence | summary | {title} ( {messages.length} ) |  |  |
| 776 | Disputes | button | {t} | type "button" · onClick {() =&gt; { setStatus(v); setPage(1); }} |  |
| 787 | Disputes | ReadError | See child or caller |  |  |
| 789 | Disputes | Empty | "No disputes here" |  | data && data.disputes.length === 0 |
| 815 | Disputes | Link | {d.order_number} | to {`/admin/orders/${d.order_id}`} | data && data.disputes.length &gt; 0 |
| 853 | Disputes | button | Check refund status | type "button" · onClick {() =&gt; reconcile(d)} | d.status === 'open' |
| 854 | Disputes | button | {refunded &gt; 0 ? 'Refund remaining balance' : refunds.some((r) =&gt; r.status === 'failed') ? 'Review failed refund' : 'Decide'} | type "button" · onClick {() =&gt; { setSel(d); setResolution(refunds.length ? 'refund' : d.dispatch_payout_policy ? 'close' : 'release'); setReviewed(fa | !refundPending |
| 864 | Disputes | Pagination | See child or caller | onPage {setPage} | data && data.disputes.length &gt; 0 |
| 868 | Disputes | Dialog | {`Decide ${sel?.order_number &#124;&#124; ''}`} |  |  |
| 869 | Disputes | ValidatedForm | See child or caller | onSubmit {go} |  |
| 873 | Disputes | ReadError | See child or caller |  |  |
| 876 | Disputes | label | {' '} I reviewed the order history and confirmed a specification mismatch. |  | sel?.dispatch_payout_policy && resolution === 'refund' |
| 876 | Disputes | input | See child or caller | type "checkbox" · onChange {(event) =&gt; setReviewed(event.target.checked)} · checked {reviewed} | sel?.dispatch_payout_policy && resolution === 'refund' |
| 879 | Disputes | AreaField | "Recovery decision if a supplier transfer was submitted" | onChange {(event) =&gt; setRecovery(event.target.value)} · optional true · maxLength {1000} | sel?.dispatch_payout_policy && resolution === 'refund' |
| 882 | Disputes | SelectField | "Outcome" · "resolution" · "resolution" | onChange {(e) =&gt; setResolution(e.target.value)} |  |
| 883 | Disputes | option | Supplier is right: complete the order and make the payout ready |  |  |
| 884 | Disputes | option | Hospital is right: refund the payment and cancel the order |  |  |
| 885 | Disputes | option | Close with no change: the order continues as it was |  |  |
| 887 | Disputes | AreaField | "Note for both sides" · "note" · "decision" | onChange {(e) =&gt; setNote(e.target.value)} |  |
| 888 | Disputes | button | Back | type "button" · onClick {() =&gt; setSel(null)} |  |
| 888 | Disputes | button | Save decision | disabled {busy &#124;&#124; outcome.held &#124;&#124; (sel?.dispatch_payout_policy && resolution === 'refund' && (!reviewed &#124;&#124; !evidence.data))} |  |
| 900 | PlatformSettings | ReadError | See child or caller |  |  |
| 921 | PlatformSettings | ReadError | See child or caller |  | failure |
| 926 | PlatformSettings | Empty | "No platform settings available" |  | data.settings.length === 0 |
| 935 | PlatformSettings | TextField | {`${label(s.setting_key)} value`} · "value" · {settingRule(s.setting_key)} | onChange {(e) =&gt; setVals({ ...vals, [s.setting_key]: e.target.value })} |  |
| 944 | PlatformSettings | button | Save | type "button" · onClick {() =&gt; save(s.setting_key)} · disabled {vals[s.setting_key] === undefined &#124;&#124; vals[s.setting_key] === s.setting_value} |  |

## pages/admin/Analytics.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 46 | Analytics | Link | Supplier performance | to "/admin/supplier-performance" |  |
| 50 | Analytics | ReadError | See child or caller |  |  |
| 75 | Analytics | Empty | "No category sales in this period" |  | data.categories.length === 0 |
| 101 | Analytics | Pagination | "Category ledger pages" | onPage {setCategoryPage} | data && k |
| 157 | Analytics | Link | Supplier verification | to "/admin/suppliers" | data && k |
| 162 | Analytics | Link | Hospital verification | to "/admin/hospitals" | data && k |
| 167 | Analytics | Link | Product approvals | to "/admin/products" | data && k |
| 172 | Analytics | Link | Manual requests | to "/admin/manual" | data && k |
| 177 | Analytics | Link | Open disputes | to "/admin/disputes" | data && k |
| 225 | Analytics | button | {showDefs ? 'Hide definitions' : 'Show definitions'} | type "button" · onClick {() =&gt; setShowDefs((v) =&gt; !v)} | data && k |

## pages/admin/AuditLogs.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 58 | AuditLogs | summary | Audit log filters |  |  |
| 62 | AuditLogs | input | "Search audit logs" · "Search action, entity or actor" | type "search" · onChange {(e) =&gt; setSearch(e.target.value)} |  |
| 71 | AuditLogs | SelectField | "Action" · {(data?.filters?.actions &#124;&#124; []).map((a) =&gt; &lt;option key={a} value={a}&gt;{a}&lt;/option&gt;)} | onChange {(e) =&gt; { setAction(e.target.value); setPage(1); }} |  |
| 72 | AuditLogs | option | All actions |  |  |
| 73 | AuditLogs | option | {a} |  |  |
| 75 | AuditLogs | SelectField | "Entity" · {(data?.filters?.entity_types &#124;&#124; []).map((t) =&gt; &lt;option key={t} value={t}&gt;{t}&lt;/option&gt;)} | onChange {(e) =&gt; { setEntityType(e.target.value); setPage(1); }} |  |
| 76 | AuditLogs | option | All entities |  |  |
| 77 | AuditLogs | option | {t} |  |  |
| 82 | AuditLogs | TextField | "From (UTC)" | type "date" · onChange {(e) =&gt; { setFrom(e.target.value); setPage(1); }} · max {to &#124;&#124; undefined} |  |
| 90 | AuditLogs | TextField | "To (UTC)" | type "date" · onChange {(e) =&gt; { setTo(e.target.value); setPage(1); }} · min {from &#124;&#124; undefined} |  |
| 97 | AuditLogs | TextField | "Bulk batch ID" · "Optional UUID" | onChange {(e) =&gt; { setBatchId(e.target.value.trim()); setPage(1); }} |  |
| 104 | AuditLogs | button | Clear filters | type "button" · onClick {clearFilters} | q &#124;&#124; action &#124;&#124; entityType &#124;&#124; batchId &#124;&#124; from &#124;&#124; to |
| 109 | AuditLogs | ReadError | See child or caller |  |  |
| 112 | AuditLogs | Empty | "No audit entries match" · Try adjusting or clearing your filters. |  | data && data.logs.length === 0 |
| 142 | AuditLogs | button | {`${isOpen ? 'Collapse' : 'Expand'} details for audit log ${row.id}`} · {isOpen ? &lt;ChevronDown size={16} aria-hidden /&gt; : &lt;ChevronRight size={16} aria-hidden /&gt;} | type "button" · onClick {() =&gt; setExpanded(isOpen ? null : row.id)} | hasDetail |
| 196 | AuditLogs | Pagination | See child or caller | onPage {setPage} | data && data.logs.length &gt; 0 |

## pages/admin/BulkBar.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 81 | BulkBar | label | See child or caller |  |  |
| 82 | BulkBar | input | See child or caller | type "checkbox" · onChange {toggleAll} · checked {allPageSelected} |  |
| 88 | BulkBar | button | {act.label} | type "button" · onClick {() =&gt; openAction(act)} · disabled {busy} | selectedRowsCount &gt; 0 |
| 98 | BulkBar | button | Clear | type "button" · onClick {() =&gt; setSelected([])} | selectedRowsCount &gt; 0 |
| 103 | BulkBar | Dialog | {modal.action?.confirmTitle &#124;&#124; `${modal.action?.label &#124;&#124; 'Bulk action'} (${selectedRowsCount})`} |  |  |
| 108 | BulkBar | form | See child or caller | onSubmit {submitBulk} |  |
| 114 | BulkBar | AreaField | {modal.action.reasonPrompt &#124;&#124; 'Reason'} · "reason" · "reject" | onChange {(e) =&gt; setReason(e.target.value)} | modal.action?.needsReason |
| 125 | BulkBar | button | Cancel | type "button" · onClick {() =&gt; setModal({ kind: 'none' })} · disabled {busy} |  |
| 126 | BulkBar | button | {busy ? 'Processing…' : (modal.action?.confirmText &#124;&#124; modal.action?.label)} | type "submit" · disabled {busy} |  |
| 133 | BulkBar | Dialog | "Bulk action summary" |  |  |
| 167 | BulkBar | Link | View audit entries | to {`/admin/audit-logs?batch_id=${encodeURIComponent(modal.result.batch_id)}`} · onClick {() =&gt; setModal({ kind: 'none' })} | user?.adminRole === 'super_admin' |
| 171 | BulkBar | button | Done | type "button" · onClick {() =&gt; setModal({ kind: 'none' })} | modal.result |

## pages/admin/Categories.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 80 | Categories | form | See child or caller | onSubmit {submit} |  |
| 82 | Categories | TextField | "Category name" | onChange {(e) =&gt; setForm({ ...form, name: e.target.value })} · required true · maxLength {150} |  |
| 84 | Categories | summary | Category options |  |  |
| 86 | Categories | TextField | "Slug" | onChange {(e) =&gt; setForm({ ...form, slug: e.target.value })} · optional true |  |
| 87 | Categories | SelectField | "Parent group" · {roots.filter((r) =&gt; !editing &#124;&#124; r.id !== dialog.category.id).map((r) =&gt; ( &lt;option key={r.id} value={r.id}&gt;{r.name}&lt;/option&gt; ))} | onChange {(e) =&gt; setForm({ ...form, parent_id: e.target.value })} |  |
| 88 | Categories | option | None (top-level group) |  |  |
| 90 | Categories | option | {r.name} |  |  |
| 93 | Categories | TextField | "Sort order" | type "number" · onChange {(e) =&gt; setForm({ ...form, sort_order: e.target.value })} · min "0" · max "10000" |  |
| 94 | Categories | label | See child or caller |  |  |
| 95 | Categories | input | See child or caller | type "checkbox" · onChange {(e) =&gt; setForm({ ...form, is_active: e.target.checked })} · checked {form.is_active} |  |
| 101 | Categories | button | Cancel | type "button" · onClick {closeEdit} · disabled {busy} | editing |
| 102 | Categories | button | {busy ? 'Saving…' : 'Save category'} | type "submit" · disabled {busy} |  |
| 114 | Categories | ReadError | See child or caller |  |  |
| 116 | Categories | Empty | "No categories yet" · Create a category group to get started. |  | data && cats.length === 0 |
| 143 | Categories | button | Edit | type "button" · onClick {() =&gt; openEdit(c)} | cats.length &gt; 0 |
| 152 | Categories | Pagination | "Category pages" | onPage {setPage} | cats.length &gt; 0 |
| 158 | Categories | Dialog | {`Edit ${dialog.category.name}`} · {categoryForm} |  | editing |

## pages/admin/SupplierPerformance.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 68 | SupplierPerformance | summary | Performance filters and export |  |  |
| 72 | SupplierPerformance | button | {p.text} | type "button" · onClick {() =&gt; pick(p)} |  |
| 75 | SupplierPerformance | TextField | "From (UTC)" · "from" · "from" | type "date" · onChange {custom('from')} · max {range.to} |  |
| 76 | SupplierPerformance | TextField | "To (UTC)" · "to" · "to" | type "date" · onChange {custom('to')} · min {range.from} |  |
| 82 | SupplierPerformance | input | "Search suppliers" · "Search supplier, city, state or GSTIN" | type "search" · onChange {(e) =&gt; setSearch(e.target.value)} |  |
| 84 | SupplierPerformance | SelectField | "Status" | onChange {(e) =&gt; { setStatus(e.target.value); setPage(1); }} |  |
| 85 | SupplierPerformance | option | All statuses |  |  |
| 86 | SupplierPerformance | option | Verified |  |  |
| 87 | SupplierPerformance | option | Under verification |  |  |
| 88 | SupplierPerformance | option | Pending |  |  |
| 89 | SupplierPerformance | option | Rejected |  |  |
| 91 | SupplierPerformance | SelectField | "Sort by" · {SORTS.map(([v, t]) =&gt; &lt;option key={v} value={v}&gt;{t}&lt;/option&gt;)} | onChange {(e) =&gt; { setSort(e.target.value); setPage(1); }} |  |
| 92 | SupplierPerformance | option | {t} |  |  |
| 95 | SupplierPerformance | button | {busyExport ? 'Preparing…' : 'Export Excel'} | type "button" · onClick {exportXlsx} · disabled {busyExport &#124;&#124; !data &#124;&#124; Boolean(invalid)} |  |
| 100 | SupplierPerformance | ReadError | See child or caller |  |  |
| 102 | SupplierPerformance | Empty | "No matching suppliers" · Try clearing your search or status filter. |  | data && data.suppliers.length === 0 |
| 129 | SupplierPerformance | Link | Orders | to {`/admin/orders?supplier_id=${s.supplier_id}`} | data && data.suppliers.length &gt; 0 |
| 130 | SupplierPerformance | Link | Verification | to "/admin/suppliers" | data && data.suppliers.length &gt; 0 |
| 143 | SupplierPerformance | summary | Performance metrics |  | data && data.suppliers.length &gt; 0 |
| 166 | SupplierPerformance | Pagination | See child or caller | onPage {setPage} | data && data.suppliers.length &gt; 0 |

## pages/admin/Users.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 60 | Users | button | See child or caller | type "button" · onClick {() =&gt; { setTab(t.key); setPage(1); }} |  |
| 75 | Users | input | "Search users" · "Search by name, email, mobile or company" | type "search" · onChange {(e) =&gt; setSearch(e.target.value)} |  |
| 88 | Users | button | Add admin | type "button" · onClick {() =&gt; setAdding(true)} |  |
| 93 | Users | ReadError | See child or caller |  |  |
| 109 | Users | Empty | "No users match" · Try another tab or a different search. |  | data && data.users.length === 0 |
| 157 | Users | select | {`Role for ${u.full_name}`} · {ADMIN_ROLES.map((r) =&gt; &lt;option key={r} value={r}&gt;{label(r)}&lt;/option&gt;)} | onChange {(e) =&gt; setRole(u, e.target.value)} | !self && u.user_type === 'admin' |
| 163 | Users | option | {label(r)} |  | !self && u.user_type === 'admin' |
| 177 | Users | button | Reactivate | type "button" · onClick {() =&gt; act(`/admin/users/${u.id}/activate`, 'Account is active again')} | suspended |
| 186 | Users | button | Reset link | type "button" · onClick {() =&gt; act(`/admin/users/${u.id}/send-reset`, (o) =&gt; (o.emailed ? 'Reset link emailed' : 'Link created, but email is not set | else suspended |
| 193 | Users | button | Suspend | type "button" · onClick {() =&gt; setSuspend(u)} | else suspended |
| 214 | Users | Pagination | See child or caller | onPage {setPage} | data && data.users.length &gt; 0 |
| 226 | Users | ReasonDialog | {`Suspend ${suspend?.full_name &#124;&#124; ''}?`} · "suspend" | onSubmit {async (reason) =&gt; { await api(`/admin/users/${suspend.id}/suspend`, { method: 'POST', body: { reason } }); toast('Account su |  |
| 251 | AddAdmin | Dialog | "Add an admin" |  |  |
| 252 | AddAdmin | ValidatedForm | See child or caller | onSubmit {submit} |  |
| 255 | AddAdmin | TextField | "Full name" · "full_name" · "full_name" |  |  |
| 256 | AddAdmin | TextField | "Email" · "email" · "email" | type "email" |  |
| 257 | AddAdmin | TextField | "Mobile" · "mobile" · "mobile" |  |  |
| 258 | AddAdmin | SelectField | "Role" · {ADMIN_ROLES.map((r) =&gt; &lt;option key={r} value={r}&gt;{label(r)}&lt;/option&gt;)} · "admin_role" · "admin_role" |  |  |
| 259 | AddAdmin | option | {label(r)} |  |  |
| 262 | AddAdmin | button | Back | type "button" · onClick {onClose} |  |
| 263 | AddAdmin | button | {busy ? 'Adding…' : 'Add admin'} | disabled {busy} |  |

## pages/errors/NotFound.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 12 | NotFound | ErrorState | See child or caller |  |  |

## pages/errors/ServiceUnavailable.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 15 | ServiceUnavailable | ErrorState | See child or caller |  |  |

## pages/errors/SessionExpired.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 10 | SessionExpired | ErrorState | See child or caller |  |  |

## pages/hospital/Cart.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 33 | Cart | ReadError | See child or caller |  |  |
| 116 | Cart | button | Back to cart | type "button" · onClick {() =&gt; { setManual(null); setParams({}); }} |  |
| 117 | Cart | Link | Keep browsing | to "/marketplace" |  |
| 130 | Cart | Empty | "Your cart is empty" · Add products from the marketplace, or negotiate a price first. |  |  |
| 130 | Cart | Link | Browse products | to "/marketplace" |  |
| 138 | Cart | ReadError | See child or caller |  | failure |
| 140 | Cart | label | Supplier for this order |  |  |
| 140 | Cart | select | {[...supplierNames].map(([id, name]) =&gt; &lt;option value={id} key={id}&gt;{name}&lt;/option&gt;)} | onChange {(event) =&gt; setSelected(event.target.value)} |  |
| 141 | Cart | option | {name} |  |  |
| 145 | Cart | Link | Request verification | to "/hospital" | gate |
| 158 | Cart | Link | Add from Favorites | to "/hospital/favorites" |  |
| 182 | Cart | Link | {i.name} | to {`/products/${i.slug}`} |  |
| 206 | Cart | input | {`Quantity for ${i.name}`} | onChange {e =&gt; { const value = e.target.value; if (quantities[i.id]) set | else i.negotiation_id |
| 236 | Cart | button | See child or caller | type "button" · onClick {() =&gt; remove(i)} |  |
| 249 | Cart | ValidatedForm | See child or caller | onSubmit {checkout} |  |
| 257 | Cart | button | Use address from transport quote | type "button" · onClick {applyQuoteAddress} | matchesQuote && !addressMatches(thread.destination) |
| 260 | Cart | TextField | "Address" · "delivery_address" · "delivery_address" | onChange {set('delivery_address')} |  |
| 262 | Cart | TextField | "City" · "delivery_city" · "delivery_city" | onChange {set('delivery_city')} |  |
| 263 | Cart | TextField | "State" · "delivery_state" · "delivery_state" | onChange {set('delivery_state')} |  |
| 264 | Cart | TextField | "Pincode" · "delivery_pincode" · "delivery_pincode" | onChange {set('delivery_pincode')} |  |
| 267 | Cart | CheckField | Installation needed | onChange {(e) =&gt; setF({ ...f, installation_required: e.target.checked })} · checked {f.installation_required} |  |
| 297 | Cart | Link | Discuss transport | to "/hospital/transport/new" |  |
| 298 | Cart | Link | View transport conversations | to "/hospital/transport" |  |
| 300 | Cart | button | {overCap ? 'Send request to our team' : 'Place order'} | type "submit" · disabled {busy &#124;&#124; outcome.held &#124;&#124; !hasTransport} |  |

## pages/hospital/CompareProducts.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 44 | CompareProducts | Empty | "Select a product to compare" · Open a product in the Marketplace and select Compare. |  | !valid |
| 48 | CompareProducts | summary | Compare delivered prices |  | valid |
| 49 | CompareProducts | form | See child or caller | onSubmit {(event) =&gt; { event.preventDefault(); setDelivery({ ...deliveryDraft }); }} | valid |
| 52 | CompareProducts | TextField | {name} | type {field === 'quantity' ? 'number' : 'text'} · onChange {(event) =&gt; setDeliveryDraft({ ...deliveryDraft, [field]: event.target.value })} · required true · min {field === 'quantity' ? 1 : undefined} · max {field === 'quantity' ? 100000 : undefined} | valid |
| 58 | CompareProducts | button | Check accepted freight | type "submit" | valid |
| 61 | CompareProducts | ReadError | See child or caller |  |  |
| 75 | CompareProducts | Link | {p.name} | to {`/products/${p.slug}`} | data |
| 77 | CompareProducts | button | {`Remove ${p.name}`} · Remove | type "button" · onClick {() =&gt; select(data.products.filter((other) =&gt; other.id !== p.id).map((other) =&gt; other.id))} | data.products.length &gt; 1 |
| 96 | CompareProducts | Link | Request freight for this quantity | to "/hospital/transport/new" | else Number(delivery.quantity) &lt; Number(p.min_order_qty) |
| 118 | CompareProducts | form | See child or caller | onSubmit {(event) =&gt; { event.preventDefault(); setPage(1); setSearch(draft.trim()); }} | valid && ids.split(',').length &lt; 3 |
| 119 | CompareProducts | TextField | "Search this subcategory" | type "search" · onChange {(event) =&gt; setDraft(event.target.value)} · maxLength {100} | valid && ids.split(',').length &lt; 3 |
| 120 | CompareProducts | button | Search | type "submit" | valid && ids.split(',').length &lt; 3 |
| 131 | CompareProducts | button | {`Add ${p.name} to comparison`} · Add | type "button" · onClick {() =&gt; select([...data.products.map((item) =&gt; item.id), p.id])} | data |
| 136 | CompareProducts | Pagination | "Product pages" | onPage {setPage} | data |

## pages/hospital/Favorites.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 48 | Favorites | ReadError | See child or caller |  |  |
| 52 | Favorites | button | Dismiss | type "button" · onClick {() =&gt; setFeedback('')} | feedback |
| 63 | Favorites | Empty | "No favorites yet" |  | data?.total === 0 |
| 65 | Favorites | Link | Browse marketplace | to "/marketplace" | data?.total === 0 |
| 76 | Favorites | Link | Back to Overview | to "/hospital" | data?.favorites?.length &gt; 0 |
| 77 | Favorites | Link | View Cart | to "/hospital/cart" | canViewCart |
| 98 | Favorites | Link | {p.name} | to {'/products/' + p.slug} | p.slug |
| 117 | Favorites | button | Add to Cart | type "button" · onClick {() =&gt; { setCartError(''); setQuantity('1'); | canViewCart && p.slug |
| 122 | Favorites | Link | Request RFQ | to {'/hospital/rfqs/new?' + new URLSearchParams({ product: p.id, name: p.name })} | canViewCart && p.slug |
| 126 | Favorites | FavoriteButton | {p.name &#124;&#124; 'unavailable product'} | onChange {saved =&gt; { setRemoving(rows =&gt; ({ ...rows, [p.id]: !saved })); if | data?.favorites?.length &gt; 0 |
| 147 | Favorites | Pagination | See child or caller | onPage {setPage} | data?.favorites?.length &gt; 0 |
| 150 | Favorites | Dialog | "Add to Cart" |  |  |
| 151 | Favorites | form | {cartError && &lt;Alert&gt;{cartError}&lt;/Alert&gt;} | onSubmit {addToCart} |  |
| 153 | Favorites | label | Quantity |  |  |
| 154 | Favorites | input | {quantity} | type "number" · onChange {event =&gt; setQuantity(event.target.value)} · required true · min "1" · max "100000" |  |
| 159 | Favorites | button | Cancel | type "button" · onClick {() =&gt; setProduct(null)} · disabled {adding} |  |
| 160 | Favorites | button | {adding ? 'Adding…' : 'Add to Cart'} | disabled {adding} |  |

## pages/hospital/Rfqs.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 39 | RfqList | Link | Back | to "/hospital" |  |
| 41 | RfqList | Link | New RFQ | to "/hospital/rfqs/new" | HOSPITAL_BUYERS.includes(user?.hospitalRole) |
| 43 | RfqList | ReadError | See child or caller |  |  |
| 46 | RfqList | Empty | "No RFQs yet" · Use an RFQ for bulk or custom needs. For a single catalogue item, the marketplace is quicker. |  | data && data.rfqs.length === 0 |
| 72 | RfqList | Link | {r.rfq_number} | to {`/hospital/rfqs/${r.id}`} | data && data.rfqs.length &gt; 0 |
| 85 | RfqList | Link | Open detail | to {`/hospital/rfqs/${r.id}`} | data && data.rfqs.length &gt; 0 |
| 92 | RfqList | Pagination | See child or caller | onPage {setPage} | data && data.rfqs.length &gt; 0 |
| 110 | RfqNew | ReadError | See child or caller |  |  |
| 126 | RfqNew | ValidatedForm | See child or caller | onSubmit {submit} |  |
| 132 | RfqNew | Link | Cancel | to "/hospital/rfqs" |  |
| 134 | RfqNew | TextField | "Title" · "ICU beds for the new wing" · "title" · "title" | onChange {set('title')} |  |
| 138 | RfqNew | button | Add another item | type "button" · onClick {() =&gt; setItems([...items, newItem()])} · disabled {items.length &gt;= 30} |  |
| 149 | RfqNew | SelectField | "Category" · {cats.categories.map(g =&gt; &lt;option key={g.id} value={g.id}&gt;{g.name}&lt;/option&gt;)} | onChange {e =&gt; { const groupId = e.target.value; setItems(rows =&gt; rows.map(row =&gt; row.ke |  |
| 153 | RfqNew | option | Choose category |  |  |
| 154 | RfqNew | option | {g.name} |  |  |
| 156 | RfqNew | SelectField | "Subcategory" · {group?.children.map(c =&gt; &lt;option key={c.id} value={c.id}&gt;{c.name}&lt;/option&gt;)} · {`items.${idx}.category_id`} · "category_id" | onChange {(e) =&gt; setItem(it.key, 'category_id', e.target.value)} |  |
| 157 | RfqNew | option | Choose |  |  |
| 158 | RfqNew | option | {c.name} |  |  |
| 160 | RfqNew | TextField | "Item" · {`items.${idx}.item_name`} · "item_name" | onChange {(e) =&gt; setItem(it.key, 'item_name', e.target.value)} |  |
| 161 | RfqNew | TextField | "Quantity" · {`items.${idx}.quantity`} · "quantity" | onChange {(e) =&gt; setItem(it.key, 'quantity', e.target.value)} |  |
| 163 | RfqNew | AreaField | "Specifications" · {`items.${idx}.specifications`} · "specifications" | onChange {(e) =&gt; setItem(it.key, 'specifications', e.target.value)} · optional true |  |
| 166 | RfqNew | button | Remove item | type "button" · onClick {() =&gt; setItems(items.filter((x) =&gt; x.key !== it.key))} | items.length &gt; 1 |
| 186 | RfqNew | TextField | "Delivery address" · "delivery_address" · "delivery_address" | onChange {set('delivery_address')} |  |
| 188 | RfqNew | TextField | "City" · "delivery_city" · "delivery_city" | onChange {set('delivery_city')} |  |
| 189 | RfqNew | TextField | "State" · "delivery_state" · "delivery_state" | onChange {set('delivery_state')} |  |
| 190 | RfqNew | TextField | "Pincode" · "delivery_pincode" · "delivery_pincode" | onChange {set('delivery_pincode')} |  |
| 191 | RfqNew | TextField | "Needed within (days)" · "required_within_days" · "required_within_days" | onChange {set('required_within_days')} · optional true |  |
| 192 | RfqNew | TextField | "Warranty needed (years)" · "warranty_years_required" · "warranty_years_required" | onChange {set('warranty_years_required')} · optional true |  |
| 193 | RfqNew | TextField | "Quotes due in (days)" · "quotes_due_days" · "quotes_due_days" | onChange {set('quotes_due_days')} · optional true |  |
| 195 | RfqNew | CheckField | Installation needed | onChange {(e) =&gt; setF({ ...f, installation_required: e.target.checked })} · checked {f.installation_required} |  |
| 196 | RfqNew | AreaField | "Notes for suppliers" · "notes" · "notes" | onChange {set('notes')} · optional true |  |
| 199 | RfqNew | Link | Cancel | to "/hospital/rfqs" |  |
| 200 | RfqNew | button | {busy ? 'Publishing…' : 'Publish RFQ'} | disabled {busy} |  |
| 222 | RfqDetail | ReadError | See child or caller |  |  |
| 241 | RfqDetail | ReadError | See child or caller |  | failure |
| 243 | RfqDetail | Link | Back to RFQs | to "/hospital/rfqs" |  |
| 251 | RfqDetail | Link | Open {data.order.order_number} | to {`/hospital/orders/${data.order.id}`} | data.order |
| 255 | RfqDetail | summary | Delivery requirements and requested items |  |  |
| 294 | RfqDetail | Empty | "No quotations yet" · Suppliers have until {dateText(rfq.quotes_due_by)} to respond. You will be notified for each one. |  | quotations.length === 0 |
| 331 | RfqDetail | summary | Breakdown |  | else quotations.length === 0 |
| 350 | RfqDetail | button | {`Accept quotation from ${q.company_name}`} · Accept | onClick {() =&gt; accept(q)} · disabled {busy &#124;&#124; outcome.held} | canAward && q.status === 'submitted' |
| 375 | RfqDetail | button | Cancel this RFQ | onClick {() =&gt; setCancel(true)} | canAward |
| 378 | RfqDetail | ReasonDialog | "Cancel this RFQ" | onSubmit {() =&gt; api(`/rfqs/${id}/cancel`, { method: 'POST' }).then(() =&gt; { toast('RFQ cancelled'); reload(); })} |  |

## pages/hospital/Team.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 70 | Team | ReadError | See child or caller |  |  |
| 84 | Team | Link | Back | to "/hospital" | data |
| 85 | Team | button | Add staff | type "button" · onClick {() =&gt; setInviting(true)} | data |
| 90 | Team | label | Sort by |  | members.length &gt; 0 |
| 91 | Team | select | {sort.order ? sort.order.key + ':' + sort.order.descending : ''} | onChange {event =&gt; { const [key, direction] = event.target.value.split(':'); sort.setOrd | members.length &gt; 0 |
| 96 | Team | option | Default order |  | members.length &gt; 0 |
| 98 | Team | option | {key[0].toUpperCase() + key.slice(1)} {descending ? 'descending' : 'ascending'} |  | members.length &gt; 0 |
| 103 | Team | label | Filter by role |  | members.length &gt; 0 |
| 104 | Team | select | {[...new Set(members.map(m =&gt; m.role))].map(role =&gt; &lt;option key={role} value={role}&gt;{label(role)}&lt;/option&gt;)} | onChange {event =&gt; { setRoleFilter(event.target.value); setPage(1); }} | members.length &gt; 0 |
| 105 | Team | option | All roles |  | members.length &gt; 0 |
| 106 | Team | option | {label(role)} |  | members.length &gt; 0 |
| 109 | Team | label | Filter by status |  | members.length &gt; 0 |
| 110 | Team | select | {Object.entries(STATUS).map(([value, [name]]) =&gt; &lt;option key={value} value={value}&gt;{name}&lt;/option&gt;)} | onChange {event =&gt; { setStatusFilter(event.target.value); setPage(1); }} | members.length &gt; 0 |
| 111 | Team | option | All statuses |  | members.length &gt; 0 |
| 112 | Team | option | {name} |  | members.length &gt; 0 |
| 115 | Team | button | Clear filters | type "button" · onClick {() =&gt; { setRoleFilter(''); setStatusFilter(''); setPage(1); }} | roleFilter &#124;&#124; statusFilter |
| 170 | Team | select | {`Role for ${m.full_name}`} · {ROLES.map(([v, t]) =&gt; &lt;option key={v} value={v}&gt;{t}&lt;/option&gt;)} | onChange {(e) =&gt; setRole(m, e.target.value)} | !m.is_me && m.status !== 'suspended' |
| 176 | Team | option | {t} |  | !m.is_me && m.status !== 'suspended' |
| 191 | Team | button | Send again | type "button" · onClick {() =&gt; call(`/team/${m.id}/resend`, {}, sent)} | m.status === 'invited' |
| 200 | Team | button | Add back | type "button" · onClick {() =&gt; call(`/team/${m.id}/reactivate`, {}, (o) =&gt; (o.emailed === null ? 'Added back' : sent(o)))} | m.status === 'suspended' |
| 208 | Team | button | {m.status === 'invited' ? 'Cancel invite' : 'Remove'} | type "button" · onClick {() =&gt; setConfirm(m)} | else m.status === 'suspended' |
| 226 | Team | Pagination | "Team pagination" | onPage {setPage} | else matches.length === 0 |
| 274 | Team | Dialog | "Invite staff member" · {inviting && &lt;Invite onDone={out =&gt; { setInviting(false); toast(sent(out)); reload(); }} /&gt;} |  |  |
| 277 | Team | Dialog | {confirm?.status === 'invited' ? 'Cancel this invitation?' : `Remove ${confirm?.full_name &#124;&#124; ''}?`} |  |  |
| 281 | Team | button | Back | type "button" · onClick {() =&gt; setConfirm(null)} |  |
| 282 | Team | button | {confirm?.status === 'invited' ? 'Cancel invite' : 'Remove'} | type "button" · onClick {async () =&gt; { const m = confirm; setConfirm(null); await call(`/team/${m. |  |
| 327 | Invite | ValidatedForm | See child or caller | onSubmit {submit} |  |
| 330 | Invite | TextField | "Full name" · "full_name" · "full_name" |  |  |
| 331 | Invite | TextField | "Email" · "email" · "email" | type "email" |  |
| 332 | Invite | TextField | "Mobile" · "mobile" · "mobile" |  |  |
| 333 | Invite | SelectField | "Role" · {ROLES.map(([v, t]) =&gt; &lt;option key={v} value={v}&gt;{t}&lt;/option&gt;)} · "role" · "role" |  |  |
| 334 | Invite | option | {t} |  |  |
| 337 | Invite | button | {busy ? 'Sending…' : 'Send invitation'} | disabled {busy} |  |

## pages/hospital/VerificationEvidence.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 40 | VerificationEvidence | form | See child or caller | onSubmit {submit} |  |
| 43 | VerificationEvidence | label | Evidence type |  |  |
| 43 | VerificationEvidence | select | {hospital.hospital_type === 'government' && &lt;option value="government_order"&gt;Official government establishment order&lt;/option&gt;} · "evidence_type" |  |  |
| 44 | VerificationEvidence | option | Clinical establishment registration |  |  |
| 45 | VerificationEvidence | option | Hospital or facility licence |  |  |
| 46 | VerificationEvidence | option | Official government establishment order |  | hospital.hospital_type === 'government' |
| 48 | VerificationEvidence | label | Issuing authority |  |  |
| 48 | VerificationEvidence | input | "issuing_authority" | required true · maxLength {150} |  |
| 49 | VerificationEvidence | label | Expiry date (if applicable) |  |  |
| 49 | VerificationEvidence | input | "expires_on" | type "date" |  |
| 50 | VerificationEvidence | label | Facility certificate |  |  |
| 50 | VerificationEvidence | input | "certificate" | type "file" · required {!evidence?.certificate_url} · accept ".pdf,.jpg,.jpeg,.png,.webp" |  |
| 51 | VerificationEvidence | FileLink | Current facility certificate |  | evidence?.certificate_url |
| 52 | VerificationEvidence | label | Procurement authorization letter (if requested) |  |  |
| 52 | VerificationEvidence | input | "authorization" | type "file" · accept ".pdf,.jpg,.jpeg,.png,.webp" |  |
| 53 | VerificationEvidence | FileLink | Current authorization letter |  | evidence?.authorization_url |
| 54 | VerificationEvidence | button | {busy ? 'Submitting…' : 'Submit for verification'} | disabled {busy} |  |

## pages/shared/Negotiations.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 25 | NegotiationsList | ReadError | See child or caller |  |  |
| 28 | NegotiationsList | Empty | "No negotiations yet" · {party === 'hospital' ? 'Open a product above ₹5,000 and choose Make an offer.' : 'Offers appear here when a hospital negotiates a product price.'} |  | data && data.negotiations.length === 0 |
| 40 | NegotiationsList | Link | Back | to {base} | data && data.negotiations.length &gt; 0 |
| 91 | NegotiationsList | Link | {n.awaiting_me ? 'Respond' : 'Open Thread'} | to {`${base}/negotiations/${n.id}`} | data && data.negotiations.length &gt; 0 |
| 100 | NegotiationsList | Pagination | See child or caller | onPage {setPage} | data && data.negotiations.length &gt; 0 |
| 125 | NegotiationDetail | ReadError | See child or caller |  |  |
| 149 | NegotiationDetail | ReadError | See child or caller |  | failure |
| 200 | NegotiationDetail | Link | Back to negotiations | to {`${base}/negotiations`} |  |
| 240 | NegotiationDetail | Link | View Cart | to {`${base}/cart`} | n.side === 'buyer' && n.in_cart && !n.ordered |
| 243 | NegotiationDetail | button | Add to cart at {inr(n.agreed_price)} | type "button" · onClick {toCart} · disabled {busy} | n.can_add_to_cart |
| 255 | NegotiationDetail | button | Accept the latest offer | type "button" · onClick {() =&gt; post({ accept: true }, 'Offer accepted')} · disabled {busy} | n.can_accept |
| 265 | NegotiationDetail | ValidatedForm | See child or caller | onSubmit {(e) =&gt; { e.preventDefault(); return post({ offer_amount: offer &#124;&#124; undefined, note: note &#124;&#124; | open |
| 272 | NegotiationDetail | TextField | "Counter offer per unit" · "offer_amount" · "counter" | onChange {(e) =&gt; setOffer(e.target.value)} · optional true | open |
| 283 | NegotiationDetail | AreaField | "Message" · "note" · "note" | onChange {(e) =&gt; setNote(e.target.value)} · optional true | open |
| 293 | NegotiationDetail | button | Walk away | type "button" · onClick {close} · disabled {busy} | open |
| 296 | NegotiationDetail | button | Send | disabled {busy &#124;&#124; (!offer && !note)} | open |

## pages/shared/Orders.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 47 | OrdersList | select | "Filter by order status" · {FILTERS.map(([value, caption]) =&gt; &lt;option key={value} value={value}&gt;{value ? caption : 'All Orders'}&lt;/option&gt;)} | onChange {(e) =&gt; { setStatus(e.target.value); setPage(1); }} |  |
| 49 | OrdersList | option | {value ? caption : 'All Orders'} |  |  |
| 59 | OrdersList | ReadError | See child or caller |  |  |
| 65 | OrdersList | input | "Search orders" · {party === "hospital" ? "Search orders" : "Search order no., hospital or supplier"} | type "search" · onChange {(e) =&gt; setSearch(e.target.value)} |  |
| 70 | OrdersList | button | Clear {supplierId ? 'supplier' : 'hospital'} filter | type "button" · onClick {() =&gt; { setParams({}); setPage(1); }} | admin && (supplierId &#124;&#124; hospitalId) |
| 74 | OrdersList | Link | Back | to {base} | !admin |
| 80 | OrdersList | Empty | "No matching orders" · Change the search or status to see more orders. |  | filtered |
| 81 | OrdersList | Empty | "No orders here" · {!admin && (party === 'hospital' ? 'Orders appear here after you check out your cart or accept a quotation.' : 'Orders show up when a hospital buys from you.')} |  | else filtered |
| 103 | OrdersList | Link | {o.order_number} | to {`${base}/orders/${o.id}`} | data && data.orders.length &gt; 0 |
| 123 | OrdersList | Link | View Detail | to {`${base}/orders/${o.id}`} | data && data.orders.length &gt; 0 |
| 130 | OrdersList | Pagination | See child or caller | onPage {setPage} | data && data.orders.length &gt; 0 |
| 194 | OrderView | ReadError | See child or caller |  |  |
| 277 | OrderView | ReadError | See child or caller |  | failure |
| 297 | OrderView | Link | Back to orders | to {`${base}/orders`} |  |
| 307 | OrderView | button | {checkout.busy ? 'Checking…' : 'Refresh and review'} | type "button" · onClick {checkout.check} · disabled {checkout.busy} | checkout.review |
| 328 | OrderView | FileLink | View supplier invoice |  | o.supplier_invoice_url |
| 348 | OrderView | button | Confirm order | onClick {() =&gt; run('confirm', {}, 'Order confirmed')} · disabled {busy} | has('confirm') |
| 349 | OrderView | button | Decline order | onClick {() =&gt; setDialog('reject')} | has('reject') |
| 352 | OrderView | button | Check payment status | onClick {checkout.check} · disabled {busy} | !checkout.busy && has('pay') && payments.some(p =&gt; ['created', 'failed'].includes(p.status)) |
| 353 | OrderView | button | Pay {inr(balance)} | onClick {() =&gt; startPayment(false)} · disabled {busy} | !checkout.busy && has('pay') |
| 354 | OrderView | button | Pay via EMI | onClick {() =&gt; startPayment(true)} · disabled {busy} | !checkout.busy && has('pay') && data.emi_eligible |
| 355 | OrderView | button | Save Dispatch Details | onClick {() =&gt; setDialog('dispatch')} | has('dispatch') |
| 356 | OrderView | button | Mark as delivered | onClick {() =&gt; run('mark-delivered', {}, 'Marked as delivered')} · disabled {busy} | has('mark_delivered') |
| 357 | OrderView | button | Mark as installed | onClick {() =&gt; run('mark-installed', {}, 'Marked as installed')} · disabled {busy} | has('mark_installed') |
| 358 | OrderView | button | Confirm delivery | onClick {() =&gt; run('confirm-delivery', {}, 'Delivery confirmed')} · disabled {busy} | has('confirm_delivery') |
| 359 | OrderView | button | Confirm installation | onClick {() =&gt; run('confirm-installation', {}, 'Installation confirmed')} · disabled {busy} | has('confirm_installation') |
| 360 | OrderView | button | {o.dispatch_payout_policy ? 'Report a quality issue' : 'Report a problem'} | onClick {() =&gt; setDialog('dispute')} | has('dispute') |
| 361 | OrderView | button | Cancel order | onClick {() =&gt; setDialog('cancel')} | !checkout.busy && has('cancel') |
| 362 | OrderView | button | Record a payment | onClick {() =&gt; { setRec({ amount: String(balance), reference: '', method: 'bank_transfer' }); setRecErr({}); setDialog('record'); }} | side === 'admin' && o.status === 'payment_pending' |
| 396 | OrderView | button | Download invoice | type "button" · onClick {() =&gt; openPdf(`/orders/${o.id}/invoice`).catch((e) =&gt; toast(e.message, 'bad'))} | ['paid', 'dispatched', 'delivered', 'installed', 'completed'].includes(o.status) |
| 404 | OrderView | FileLink | Dispatch evidence |  | delivery?.dispatch_evidence_url |
| 456 | OrderView | ReasonDialog | "Decline this order" | onSubmit {(r) =&gt; api(`/orders/${id}/reject`, { method: 'POST', body: { reason: r } }).then(() =&gt; { toast('Order declined'); reload(); |  |
| 457 | OrderView | ReasonDialog | {data.supplier_cancel_fee_paise ? `Cancel order and pay ${inr(data.supplier_cancel_fee_paise / 100)}` : 'Cancel this order'} · "cancel" | onSubmit {async (r) =&gt; { try { await api(`/orders/${id}/cancel`, { method: 'POST', body: { reason: r, accepted_fee |  |
| 466 | OrderView | ReasonDialog | "Report a problem" | onSubmit {(r) =&gt; api(`/orders/${id}/dispute`, { method: 'POST', body: { reason: r } }).then(() =&gt; { toast('Your report was sent. The s | !o.dispatch_payout_policy |
| 467 | OrderView | Dialog | "Report a quality issue" |  | o.dispatch_payout_policy |
| 468 | OrderView | form | See child or caller | onSubmit {sendQualityClaim} | o.dispatch_payout_policy |
| 471 | OrderView | SelectField | "Purchased item" · {items.map((item) =&gt; &lt;option key={item.id} value={item.id}&gt;{item.item_name}&lt;/option&gt;)} | onChange {(event) =&gt; setQuality({ ...quality, order_item_id: event.target.value })} · required true | o.dispatch_payout_policy |
| 473 | OrderView | option | Choose an item |  | o.dispatch_payout_policy |
| 474 | OrderView | option | {item.item_name} |  | o.dispatch_payout_policy |
| 476 | OrderView | TextField | "Promised specification" | onChange {(event) =&gt; setQuality({ ...quality, specification: event.target.value })} · required true · maxLength {500} | o.dispatch_payout_policy |
| 478 | OrderView | AreaField | "Describe the mismatch" | onChange {(event) =&gt; setQuality({ ...quality, reason: event.target.value })} · required true · maxLength {2000} | o.dispatch_payout_policy |
| 480 | OrderView | FileField | "Private evidence" | onChange {(url) =&gt; setQuality({ ...quality, evidence_url: url })} | o.dispatch_payout_policy |
| 481 | OrderView | button | Send for review | type "submit" · disabled {busy &#124;&#124; outcome.held &#124;&#124; !quality.evidence_url &#124;&#124; quality.reason.trim().length &lt; 10} | o.dispatch_payout_policy |
| 486 | OrderView | Dialog | "Dispatch details" |  |  |
| 487 | OrderView | ValidatedForm | {needsDispatchEvidence && &lt;FileField label="Dispatch evidence" value={ship.dispatch_evidence_url} onChange={(url) =&gt; setShip({ ...ship, dispatch_evidence_url: url })} /&gt;} | onSubmit {dispatch} |  |
| 489 | OrderView | TextField | "Carrier or transporter" · "carrier_name" · "carrier_name" | onChange {(e) =&gt; setShip({ ...ship, carrier_name: e.target.value })} |  |
| 490 | OrderView | TextField | "Tracking / AWB number" · "tracking_reference" · "tracking_reference" | onChange {(e) =&gt; setShip({ ...ship, tracking_reference: e.target.value })} · optional true |  |
| 491 | OrderView | TextField | "Your invoice number" · "supplier_invoice_number" · "supplier_invoice_number" | onChange {(e) =&gt; setShip({ ...ship, supplier_invoice_number: e.target.value })} |  |
| 492 | OrderView | FileField | "Invoice copy (optional)" | onChange {(url) =&gt; setShip({ ...ship, supplier_invoice_url: url })} |  |
| 493 | OrderView | FileField | "Dispatch evidence" | onChange {(url) =&gt; setShip({ ...ship, dispatch_evidence_url: url })} | needsDispatchEvidence |
| 494 | OrderView | button | Back | type "button" · onClick {() =&gt; setDialog('')} |  |
| 494 | OrderView | button | Save Dispatch Details | disabled {busy} |  |
| 498 | OrderView | Dialog | {pay?.preferEmi ? 'Test EMI payment' : 'Test payment'} |  |  |
| 502 | OrderView | button | Back | onClick {checkout.dismiss} |  |
| 502 | OrderView | button | Simulate {pay?.preferEmi ? ' EMI' : ''} payment | onClick {checkout.simulate} · disabled {busy} |  |
| 506 | OrderView | Dialog | "Record a payment" |  |  |
| 507 | OrderView | ValidatedForm | See child or caller | onSubmit {recordPayment} |  |
| 510 | OrderView | TextField | "Amount received" · "amount" · "amount" | onChange {(e) =&gt; setRec({ ...rec, amount: e.target.value })} |  |
| 511 | OrderView | TextField | "Bank reference or cheque number" · "reference" · "reference" | onChange {(e) =&gt; setRec({ ...rec, reference: e.target.value })} |  |
| 512 | OrderView | SelectField | "Method" · "method" · "method" | onChange {(e) =&gt; setRec({ ...rec, method: e.target.value })} |  |
| 512 | OrderView | option | Bank transfer |  |  |
| 512 | OrderView | option | Cheque |  |  |
| 512 | OrderView | option | Cash |  |  |
| 513 | OrderView | button | Back | type "button" · onClick {() =&gt; setDialog('')} |  |
| 513 | OrderView | button | Record payment | disabled {busy} |  |

## pages/shared/Reports.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 42 | FinancialLedger | Pagination | "Financial ledger pages" | onPage {setPage} |  |
| 68 | Reports | ReadError | See child or caller |  |  |

## pages/shared/Service.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 28 | WarrantyList | ReadError | See child or caller |  |  |
| 30 | WarrantyList | Empty | "No warranties yet" · Warranty details appear here once an order is completed. |  | data && data.warranties.length === 0 |
| 59 | WarrantyList | Pagination | See child or caller | onPage {setPage} | data && data.warranties.length &gt; 0 |
| 92 | WarrantyRow | Link | {w.order_number} | to {`${base}/orders/${w.order_id}`} | w.order_id |
| 96 | WarrantyRow | Link | {w.order_number} | to {`${base}/orders/${w.order_id}`} | party === 'hospital' && w.order_id |
| 109 | WarrantyRow | TextField | "Serial number" · "serial_number" | onChange {(e) =&gt; setSerial(e.target.value)} | edit |
| 110 | WarrantyRow | TextField | "Installation date" · "installation_date" | type "date" · onChange {(e) =&gt; setDate(e.target.value)} | edit |
| 128 | WarrantyRow | button | Save | onClick {save} | edit |
| 129 | WarrantyRow | button | Cancel | onClick {() =&gt; setEdit(false)} | edit |
| 133 | WarrantyRow | button | Edit serial | onClick {() =&gt; setEdit(true)} | else edit |
| 134 | WarrantyRow | Link | Raise request | to {`${base}/service/new?warranty=${w.id}`} | else edit |
| 163 | ServiceList | Link | Back | to {base} | party === 'hospital' |
| 164 | ServiceList | Link | New Service Ticket | to {`${base}/service/new`} | party === 'hospital' |
| 167 | ServiceList | label | Ticket status |  | else party === 'hospital' |
| 167 | ServiceList | select | {['open', 'acknowledged', 'in_progress', 'resolved', 'closed'].map(value =&gt; &lt;option key={value} value={value}&gt;{label(value)}&lt;/option&gt;)} | onChange {event =&gt; { setStatus(event.target.value); setPage(1); }} | else party === 'hospital' |
| 168 | ServiceList | option | All tickets |  | else party === 'hospital' |
| 169 | ServiceList | option | {label(value)} |  | else party === 'hospital' |
| 171 | ServiceList | Link | Back | to {base} | else party === 'hospital' |
| 173 | ServiceList | ReadError | See child or caller |  |  |
| 176 | ServiceList | Empty | {party === 'supplier' && status ? 'No tickets with this status' : 'No service requests'} · {party === 'hospital' ? 'Raise a request from the Warranty page when something needs attention.' : 'Requests from hospitals show up here.'} |  | data && data.requests.length === 0 |
| 207 | ServiceList | Link | {r.ticket_number} | to {`${base}/service/${r.id}`} | data && data.requests.length &gt; 0 |
| 235 | ServiceList | Link | {party === 'supplier' ? 'Manage' : 'View'} | to {`${base}/service/${r.id}`} | data && data.requests.length &gt; 0 |
| 242 | ServiceList | Pagination | See child or caller | onPage {setPage} | data && data.requests.length &gt; 0 |
| 332 | ServiceNew | SelectField | "Equipment source" | onChange {(e) =&gt; { setExternal(e.target.value === 'external'); setConfirmed(false); setErrs({}); }} · disabled {busy} |  |
| 334 | ServiceNew | option | Equipment purchased on HospiBazaar |  |  |
| 335 | ServiceNew | option | Other equipment or furniture |  |  |
| 337 | ServiceNew | ReadError | See child or caller |  | !external && failure && !data |
| 339 | ServiceNew | Empty | "No linked equipment available" · A service ticket needs an item from your warranty registry. |  | !external && data.warranties.length === 0 |
| 340 | ServiceNew | Link | View warranty registry | to {`${base}/warranty`} | !external && data.warranties.length === 0 |
| 343 | ServiceNew | ValidatedForm | See child or caller | onSubmit {submit} | else !external && data.warranties.length === 0 |
| 349 | ServiceNew | Link | Back to service requests | to {`${base}/service`} | else !external && data.warranties.length === 0 |
| 355 | ServiceNew | TextField | "Equipment name" | onChange {(e) =&gt; setEquipment(e.target.value)} · required true · maxLength {250} | external |
| 356 | ServiceNew | SelectField | "Purchase month" · {months.map((month, index) =&gt; &lt;option key={month} value={index + 1}&gt;{month}&lt;/option&gt;)} | onChange {(e) =&gt; setPurchase({ ...purchase, month: e.target.value })} · required true | external |
| 357 | ServiceNew | option | Choose month |  | external |
| 358 | ServiceNew | option | {month} |  | external |
| 360 | ServiceNew | SelectField | "Purchase year" · {Array.from({ length: currentYear - 1899 }, (_, i) =&gt; currentYear - i).map((year) =&gt; &lt;option key={year} value={year}&gt;{year}&lt;/option&gt;)} | onChange {(e) =&gt; setPurchase({ ...purchase, year: e.target.value })} · required true | external |
| 361 | ServiceNew | option | Choose year |  | external |
| 362 | ServiceNew | option | {year} |  | external |
| 366 | ServiceNew | SelectField | "Product" · "warranty_id" · "id" | onChange {set('warranty_id')} | else external |
| 367 | ServiceNew | option | Choose an item |  | else external |
| 369 | ServiceNew | option | {w.item_name} ( {w.order_number} ) {w.serial_number ? `, ${w.serial_number}` : ''} {w.expired ? ', warranty expired' : ''} |  | else external |
| 375 | ServiceNew | SelectField | "Priority" · "priority" · "priority" | onChange {set('priority')} | else !external && data.warranties.length === 0 |
| 376 | ServiceNew | option | Low |  | else !external && data.warranties.length === 0 |
| 377 | ServiceNew | option | Normal |  | else !external && data.warranties.length === 0 |
| 378 | ServiceNew | option | High |  | else !external && data.warranties.length === 0 |
| 379 | ServiceNew | option | Critical, equipment is down |  | else !external && data.warranties.length === 0 |
| 382 | ServiceNew | TextField | "What is wrong?" · "issue_summary" · "issue_summary" | onChange {set('issue_summary')} | else !external && data.warranties.length === 0 |
| 385 | ServiceNew | AreaField | "Details" · "description" · "required_service_details" | onChange {set('description')} · required true | else !external && data.warranties.length === 0 |
| 388 | ServiceNew | TextField | {external ? 'Equipment photos and optional video' : 'Photos or video'} | type "file" · onChange {selectMedia} · disabled {busy} · accept ".jpg,.jpeg,.png,.webp,.mp4" | else !external && data.warranties.length === 0 |
| 397 | ServiceNew | button | Go back | type "button" · onClick {() =&gt; setConfirmed(false)} · disabled {busy} | confirmed |
| 398 | ServiceNew | Link | Cancel | to {`${base}/service`} | else !external && data.warranties.length === 0 |
| 399 | ServiceNew | button | {confirmed ? 'Confirm and submit ticket' : external ? 'Review visit fee' : 'Submit ticket'} | disabled {busy} | else !external && data.warranties.length === 0 |
| 414 | ServiceDetail | ReadError | See child or caller |  |  |
| 458 | ServiceDetail | FileLink | {file.original_name} |  | data.media?.length &gt; 0 |
| 459 | ServiceDetail | FileLink | View equipment photo |  | r.equipment_photo_name |
| 466 | ServiceDetail | ReadError | See child or caller |  | failure |
| 486 | ServiceDetail | Link | Back to service requests | to {`${base}/service`} |  |
| 516 | ServiceDetail | ValidatedForm | See child or caller | onSubmit {send} | r.status !== 'closed' |
| 523 | ServiceDetail | SelectField | "Change status" · "status" · "status" | onChange {(e) =&gt; setStatus(e.target.value)} · optional true | party !== 'hospital' |
| 524 | ServiceDetail | option | Keep as it is |  | party !== 'hospital' |
| 525 | ServiceDetail | option | Acknowledged |  | party !== 'hospital' |
| 526 | ServiceDetail | option | In progress |  | party !== 'hospital' |
| 527 | ServiceDetail | option | Resolved |  | party !== 'hospital' |
| 531 | ServiceDetail | AreaField | {party === 'supplier' ? 'Engineer resolution notes' : 'Add an update'} · "message" · "message" | onChange {(e) =&gt; setMsg(e.target.value)} | r.status !== 'closed' |
| 537 | ServiceDetail | button | Close request | type "button" · onClick {close} · disabled {busy} | party === 'hospital' |
| 539 | ServiceDetail | button | {party === 'hospital' ? 'Post Note' : 'Update Ticket'} | disabled {busy &#124;&#124; !msg.trim()} | r.status !== 'closed' |

## pages/shared/Transport.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 15 | TransportInbox | ReadError | See child or caller |  |  |
| 19 | TransportInbox | Link | {base === '/supplier' ? thread.hospital_name : thread.company_name} · {thread.destination.city} | to {`${base}/transport/${thread.id}`} | data |
| 24 | TransportInbox | Pagination | See child or caller | onPage {setPage} | data |
| 51 | TransportNew | form | See child or caller | onSubmit {start} |  |
| 56 | TransportNew | TextField | {name} | onChange {(event) =&gt; setDestination({ ...destination, [field]: event.target.value })} · required true |  |
| 59 | TransportNew | button | Start conversation | type "submit" · disabled {busy} |  |
| 74 | TransportDetail | ReadError | See child or caller |  | result.failure |
| 106 | TransportDetail | Link | Back to transport conversations | to {`${base}/transport`} |  |
| 108 | TransportDetail | ReadError | See child or caller |  |  |
| 115 | TransportDetail | form | See child or caller | onSubmit {quoteFreight} | side === 'supplier' |
| 116 | TransportDetail | TextField | "Freight amount in INR" | onChange {(event) =&gt; setAmount(event.target.value)} · required true | side === 'supplier' |
| 118 | TransportDetail | button | Send freight quote | type "submit" · disabled {busy} | side === 'supplier' |
| 121 | TransportDetail | Link | Use quote in cart | to {`/hospital/cart?transport=${id}`} | quote.accepted_at |
| 122 | TransportDetail | button | Accept transport quote | type "button" · onClick {() =&gt; run(async () =&gt; { await api(`${path}/quotes/${quote.id}/accept`, { method: 'POST' }); await resu · disabled {busy} | else quote.accepted_at |
| 129 | TransportDetail | button | Load earlier messages | type "button" · onClick {() =&gt; run(async () =&gt; { const older = await api(`${path}?before=${before}`); setHistory({ messages: [...ol · disabled {busy} | before |
| 138 | TransportDetail | form | See child or caller | onSubmit {send} |  |
| 139 | TransportDetail | label | Message |  |  |
| 139 | TransportDetail | textarea | {draft} | onChange {(event) =&gt; { setDraft(event.target.value); draftId.current = null; }} · maxLength {3000} |  |
| 141 | TransportDetail | button | Send message | type "submit" · disabled {busy &#124;&#124; !draft.trim()} |  |

## pages/shared/Wallet.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 12 | Rows | Empty | "No records" |  |  |
| 49 | SupplierWallet | ReadError | See child or caller |  | summary.failure |
| 57 | SupplierWallet | form | See child or caller | onSubmit {submit} |  |
| 59 | SupplierWallet | TextField | "Withdrawal amount (₹)" | onChange {(e) =&gt; setAmount(e.target.value)} · required true |  |
| 60 | SupplierWallet | button | {busy ? 'Submitting…' : 'Request withdrawal'} | disabled {busy &#124;&#124; !Number(totals.withdrawable_paise)} |  |
| 65 | SupplierWallet | ReadError | See child or caller |  |  |
| 67 | SupplierWallet | Link | View order | to {`/supplier/orders/${r.order_id}`} | r.order_id |
| 69 | SupplierWallet | Pagination | See child or caller | onPage {setEntryPage} | entries.data |
| 73 | SupplierWallet | ReadError | See child or caller |  |  |
| 77 | SupplierWallet | Pagination | See child or caller | onPage {setRequestPage} | withdrawals.data |
| 128 | AdminWallet | Link | {r.order_number} | to {`/admin/orders/${r.order_id &#124;&#124; r.id}`} |  |
| 130 | AdminWallet | button | {title} | type "button" · onClick {() =&gt; open(r, action, title, prompt, extra)} |  |
| 138 | AdminWallet | button | Review bank details | type "button" · onClick {() =&gt; showBankDetails(r.id)} | r.status === 'approved' |
| 170 | AdminWallet | SelectField | "Queue" · {Object.entries(sections).map(([id, title]) =&gt; &lt;option key={id} value={id}&gt;{title}&lt;/option&gt;)} | onChange {(e) =&gt; { setSection(e.target.value); setPage(1); setBankDetails(null); setError(''); }} |  |
| 171 | AdminWallet | option | {title} |  |  |
| 173 | AdminWallet | ReadError | See child or caller |  |  |
| 175 | AdminWallet | Pagination | See child or caller | onPage {setPage} | data.data?.pages &gt; 1 |
| 181 | AdminWallet | button | Hide bank details | type "button" · onClick {() =&gt; setBankDetails(null)} | bankDetails |
| 185 | AdminWallet | form | See child or caller | onSubmit {save} | dialog |
| 188 | AdminWallet | TextField | "Amount received (₹)" | onChange {(e) =&gt; setAmount(e.target.value)} · required true | section === 'debts' |
| 189 | AdminWallet | TextField | {dialog.prompt} | onChange {(e) =&gt; setValue(e.target.value)} · required true · maxLength {500} | dialog.prompt |
| 190 | AdminWallet | button | Back | type "button" · onClick {() =&gt; setDialog(null)} · disabled {working} | dialog |
| 191 | AdminWallet | button | {working ? 'Saving…' : 'Confirm'} | disabled {working} | dialog |

## pages/supplier/Products.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 32 | ProductList | label | Search this page |  |  |
| 33 | ProductList | input | {hasSku ? 'Product, model or SKU' : 'Product or model'} | type "search" · onChange {event =&gt; setSearch(event.target.value)} |  |
| 36 | ProductList | Link | Back | to "/supplier" |  |
| 37 | ProductList | Link | Add Product | to "/supplier/products/new" |  |
| 39 | ProductList | ReadError | See child or caller |  |  |
| 43 | ProductList | Empty | "No products yet" · Add your first product. Saving keeps it as a draft until you send it for approval. |  | data && data.products.length === 0 |
| 73 | ProductList | Link | {p.name} | to {`/supplier/products/${p.id}`} | data && data.products.length &gt; 0 |
| 92 | ProductList | button | Send for approval | type "button" · onClick {() =&gt; act(p.id, '/submit', 'Sent for approval')} | ['draft', 'rejected'].includes(p.status) |
| 95 | ProductList | button | Take offline | type "button" · onClick {() =&gt; act(p.id, '/deactivate', 'Taken offline')} | p.status === 'approved' |
| 98 | ProductList | button | Put online | type "button" · onClick {() =&gt; act(p.id, '/activate', 'Back online')} | p.status === 'inactive' |
| 100 | ProductList | Link | Edit | to {`/supplier/products/${p.id}`} | data && data.products.length &gt; 0 |
| 108 | ProductList | Pagination | See child or caller | onPage {setPage} | data && data.products.length &gt; 0 |
| 142 | ProductForm | ReadError | See child or caller |  |  |
| 143 | ProductForm | ReadError | See child or caller |  |  |
| 174 | ProductForm | Link | Return to Products | to "/supplier/products" |  |
| 194 | ProductForm | Link | Cancel | to "/supplier/products" |  |
| 196 | ProductForm | ValidatedForm | See child or caller | onSubmit {save} |  |
| 203 | ProductForm | TextField | "Product name" · "name" · "name" | onChange {set('name')} |  |
| 205 | ProductForm | SelectField | "Category" · {meta.categories.map((c) =&gt; &lt;option key={c.id} value={c.id}&gt;{c.name}&lt;/option&gt;)} · "category_id" · "category_id" | onChange {set('category_id')} |  |
| 206 | ProductForm | option | Choose |  |  |
| 207 | ProductForm | option | {c.name} |  |  |
| 209 | ProductForm | TextField | "Brand" · "brand" · {!requireCatalog ? "brand" : "new_brand"} | onChange {set('brand')} · required {requireCatalog} · optional {!requireCatalog} |  |
| 210 | ProductForm | TextField | "Model number" · "model_number" · {!requireCatalog ? "model_number" : "new_model_number"} | onChange {set('model_number')} · required {requireCatalog} · optional {!requireCatalog} |  |
| 211 | ProductForm | TextField | "SKU ID" · "sku" · {!requireCatalog ? "sku" : "new_sku"} | onChange {set('sku')} · required {requireCatalog} · optional {!requireCatalog} |  |
| 213 | ProductForm | TextField | "Short summary" · "short_description" · {!requireCatalog ? "short_description" : "new_short_description"} | onChange {set('short_description')} · required {requireCatalog} · optional {!requireCatalog} |  |
| 216 | ProductForm | AreaField | "Description" · "description" · {!requireCatalog ? "description" : "new_description"} | onChange {set('description')} · required {requireCatalog} · optional {!requireCatalog} |  |
| 224 | ProductForm | TextField | "Unit price (INR, excl. GST)" · "unit_price" · "unit_price" | onChange {set('unit_price')} |  |
| 225 | ProductForm | TextField | "GST rate (%)" · "gst_rate" · "gst_rate" | onChange {set('gst_rate')} | !requireCatalog |
| 226 | ProductForm | SelectField | "GST rate" · "gst_rate" · "new_gst_rate" | onChange {set('gst_rate')} · required true | else !requireCatalog |
| 227 | ProductForm | option | 12% |  | else !requireCatalog |
| 227 | ProductForm | option | 18% |  | else !requireCatalog |
| 229 | ProductForm | TextField | "Default transport (%)" · "default_transport_percent" · {!requireCatalog ? 'optional_transport_percent' : 'transport_percent'} | onChange {set('default_transport_percent')} · required {requireCatalog} · optional {!requireCatalog} |  |
| 230 | ProductForm | TextField | "HSN code" · "hsn_code" · {!requireCatalog ? "hsn_code" : "new_hsn_code"} | onChange {set('hsn_code')} · required {requireCatalog} · optional {!requireCatalog} |  |
| 231 | ProductForm | TextField | "Minimum order quantity" · "min_order_qty" · "min_order_qty" | onChange {set('min_order_qty')} |  |
| 232 | ProductForm | SelectField | "Stock" · "stock_status" · "stock_status" | onChange {set('stock_status')} |  |
| 233 | ProductForm | option | In stock |  |  |
| 234 | ProductForm | option | Made to order |  |  |
| 235 | ProductForm | option | Out of stock |  |  |
| 237 | ProductForm | TextField | "Available stock quantity" · "stock_quantity" · {!requireCatalog ? 'optional_stock_quantity' : 'stock_quantity'} | onChange {set('stock_quantity')} · required {requireCatalog} · optional {!requireCatalog} |  |
| 238 | ProductForm | TextField | "Units you can make within dispatch time" · "production_capacity" · {!requireCatalog ? 'optional_stock_quantity' : 'stock_quantity'} | onChange {set('production_capacity')} · required {requireCatalog} · optional {!requireCatalog} | f.stock_status === 'made_to_order' |
| 239 | ProductForm | TextField | "Dispatch time (days)" · "lead_time_days" · "lead_time_days" | onChange {set('lead_time_days')} · optional true | !requireCatalog |
| 240 | ProductForm | SelectField | "Dispatch time (days)" · {Array.from({ length: 13 }, (_, i) =&gt; i + 3).map((days) =&gt; &lt;option key={days} value={days}&gt;{days} days&lt;/option&gt;)} · "lead_time_days" · "dispatch_days" | onChange {set('lead_time_days')} · required true | else !requireCatalog |
| 241 | ProductForm | option | Choose |  | else !requireCatalog |
| 242 | ProductForm | option | {days} days |  | else !requireCatalog |
| 244 | ProductForm | TextField | "Warranty (months)" · "warranty_months" · "warranty_months" | onChange {set('warranty_months')} · optional true | !requireCatalog |
| 245 | ProductForm | SelectField | "Warranty" · {warrantyChoices.map((months) =&gt; &lt;option key={months} value={months}&gt;{months === 6 ? '6 months' : months === 12 ? '1 year' : `${months / 12} years`}&lt;/option&gt;)} · "warranty_months" · "product_warranty" | onChange {set('warranty_months')} · disabled {!warrantyChoices.length} · required true | else !requireCatalog |
| 246 | ProductForm | option | {warrantyChoices.length ? 'Choose' : 'Choose a category first'} |  | else !requireCatalog |
| 247 | ProductForm | option | {months === 6 ? '6 months' : months === 12 ? '1 year' : `${months / 12} years`} |  | else !requireCatalog |
| 249 | ProductForm | SelectField | "Shipping" · "logistics_type" · "logistics_type" | onChange {set('logistics_type')} |  |
| 250 | ProductForm | option | Large equipment or furniture |  |  |
| 251 | ProductForm | option | Small parcel |  |  |
| 255 | ProductForm | CheckField | I can install this product | onChange {(e) =&gt; setF({ ...f, installation_available: e.target.checked })} · checked {f.installation_available} |  |
| 264 | ProductForm | TextField | {i === 0 ? 'Name' : 'Name '} · "Motors" · "specifications.key" · "key" | onChange {(e) =&gt; setSpecs(specs.map((x, j) =&gt; (j === i ? { ...x, k: e.target.value } : x)))} |  |
| 265 | ProductForm | TextField | {i === 0 ? 'Value' : 'Value '} · "5" · {`specifications.${s.k.trim()}`} · "spec" | onChange {(e) =&gt; setSpecs(specs.map((x, j) =&gt; (j === i ? { ...x, v: e.target.value } : x)))} |  |
| 266 | ProductForm | button | "Remove this row" | type "button" · onClick {() =&gt; setSpecs(specs.length &gt; 1 ? specs.filter((_, j) =&gt; j !== i) : [{ key: Math.random(), k: '', v: '' }])} |  |
| 271 | ProductForm | button | Add a row | type "button" · onClick {() =&gt; setSpecs([...specs, { key: Math.random(), k: '', v: '' }])} |  |
| 282 | ProductForm | a | Photo | href {u} | images.length &gt; 0 |
| 283 | ProductForm | button | Remove | type "button" · onClick {() =&gt; setImages(images.filter((x) =&gt; x !== u))} | images.length &gt; 0 |
| 289 | ProductForm | FileField | "Add a photo" | onChange {(url) =&gt; setImages((old) =&gt; [...old, url])} · accept ".jpg,.jpeg,.png,.webp" | images.length &lt; 8 |
| 295 | ProductForm | a | {label(d.document_type)} | href {d.file_url} | docs.length &gt; 0 |
| 296 | ProductForm | button | Remove | type "button" · onClick {() =&gt; setDocs(docs.filter((x) =&gt; x !== d))} | docs.length &gt; 0 |
| 306 | ProductForm | button | {busy ? 'Saving…' : 'Save product'} | disabled {busy} | !locked |
| 327 | DocAdder | SelectField | "Document type" · {['brochure', 'datasheet', 'certificate', 'manual', 'other'].map((t) =&gt; &lt;option key={t} value={t}&gt;{label(t)}&lt;/option&gt;)} · "document_type" · "document_type" | onChange {(e) =&gt; setType(e.target.value)} |  |
| 328 | DocAdder | option | {label(t)} |  |  |
| 330 | DocAdder | FileField | "Add a document" | onChange {(url) =&gt; onAdd({ document_type: type, file_url: url })} · accept ".pdf,.jpg,.jpeg,.png" |  |
| 345 | QuickUpdate | ValidatedForm | See child or caller | onSubmit {go} |  |
| 352 | QuickUpdate | TextField | "Unit price (INR, excl. GST)" · "unit_price" · "unit_price" | onChange {(e) =&gt; setV({ ...v, unit_price: e.target.value })} |  |
| 353 | QuickUpdate | SelectField | "Stock" · "stock_status" · "stock_status" | onChange {(e) =&gt; setV({ ...v, stock_status: e.target.value })} |  |
| 354 | QuickUpdate | option | In stock |  |  |
| 355 | QuickUpdate | option | Made to order |  |  |
| 356 | QuickUpdate | option | Out of stock |  |  |
| 359 | QuickUpdate | TextField | "Production capacity for new orders" · "production_capacity" · "optional_stock_quantity" | onChange {(e) =&gt; setV({ ...v, production_capacity: e.target.value })} | v.stock_status === 'made_to_order' |
| 360 | QuickUpdate | TextField | "Units available for new orders" · "stock_quantity" · "optional_stock_quantity" | onChange {(e) =&gt; setV({ ...v, stock_quantity: e.target.value })} | else v.stock_status === 'made_to_order' |
| 362 | QuickUpdate | button | Update price and stock |  |  |

## pages/supplier/Rfqs.jsx

| Line | Component | Control | Label or binding | Action and constraints | Nearest inline condition |
|---|---|---|---|---|---|
| 26 | SupplierRfqList | ReadError | See child or caller |  |  |
| 29 | SupplierRfqList | Empty | "No RFQs yet" · RFQs for your categories appear here as soon as hospitals send them. |  | data && data.rfqs.length === 0 |
| 38 | SupplierRfqList | Link | Back | to "/supplier" | data && data.rfqs.length &gt; 0 |
| 72 | SupplierRfqList | Link | {r.rfq_number} | to {`/supplier/rfqs/${r.id}`} | data && data.rfqs.length &gt; 0 |
| 96 | SupplierRfqList | Link | {actionLabel} | to {`/supplier/rfqs/${r.id}`} | data && data.rfqs.length &gt; 0 |
| 109 | SupplierRfqList | Pagination | See child or caller | onPage {setPage} | data && data.rfqs.length &gt; 0 |
| 128 | SupplierRfqDetail | ReadError | See child or caller |  |  |
| 136 | SupplierRfqDetail | ReadError | See child or caller |  | failure |
| 161 | SupplierRfqDetail | Link | Back to RFQs | to "/supplier/rfqs" |  |
| 178 | SupplierRfqDetail | QuoteForm | See child or caller |  | editable |
| 191 | SupplierRfqDetail | button | Withdraw my quotation | type "button" · onClick {() =&gt; api(`/supplier/rfqs/${id}/withdraw`, { method: 'POST' }).then(() =&gt; { toast('Quotation withdrawn'); reload(); }).catch | quotation && quotation.status === 'submitted' && open |
| 200 | SupplierRfqDetail | ReasonDialog | "Decline this RFQ" | onSubmit {() =&gt; api(`/supplier/rfqs/${id}/decline`, { method: 'POST' }).then(() =&gt; { toast('RFQ declined'); reload(); })} |  |
| 299 | QuoteForm | ValidatedForm | See child or caller | onSubmit {submit} |  |
| 323 | QuoteForm | TextField | "Unit price (₹)" · {`items.${idx}.unit_price`} · "unit_price" | onChange {(e) =&gt; setRow(idx, 'unit_price', e.target.value)} |  |
| 324 | QuoteForm | TextField | "GST rate (%)" · {`items.${idx}.gst_rate`} · "gst_rate" | onChange {(e) =&gt; setRow(idx, 'gst_rate', e.target.value)} |  |
| 325 | QuoteForm | SelectField | "Catalog product" | onChange {(e) =&gt; setRow(idx, 'product_id', e.target.value)} |  |
| 326 | QuoteForm | option | Quote by description |  |  |
| 328 | QuoteForm | option | {p.name} {p.model_number ? ` · ${p.model_number}` : ''} |  |  |
| 331 | QuoteForm | SelectField | "Dispatch time (days)" · {Array.from({ length: 13 }, (_, i) =&gt; i + 3).map((day) =&gt; &lt;option key={day} value={day}&gt;{day} days&lt;/option&gt;)} · {`items.${idx}.dispatch_days`} | onChange {(e) =&gt; setRow(idx, 'dispatch_days', e.target.value)} | else selectedProduct(rows[idx]) |
| 332 | QuoteForm | option | Choose |  | else selectedProduct(rows[idx]) |
| 333 | QuoteForm | option | {day} days |  | else selectedProduct(rows[idx]) |
| 335 | QuoteForm | TextField | "Item warranty (months)" · {`items.${idx}.warranty_months`} · "optionalMonths" | onChange {(e) =&gt; setRow(idx, 'warranty_months', e.target.value)} | else selectedProduct(rows[idx]) |
| 338 | QuoteForm | TextField | "Brand and model" · {`items.${idx}.brand_model`} · "brand_model" | onChange {(e) =&gt; setRow(idx, 'brand_model', e.target.value)} · optional true |  |
| 352 | QuoteForm | TextField | "Freight (₹, GST included)" · "freight_charge" · "quoteCharge" | onChange {set('freight_charge')} |  |
| 353 | QuoteForm | TextField | "Installation (₹, GST included)" · "installation_charge" · "quoteCharge" | onChange {set('installation_charge')} |  |
| 354 | QuoteForm | TextField | "Service (₹, GST included)" · "service_charge" · "quoteCharge" | onChange {set('service_charge')} |  |
| 355 | QuoteForm | TextField | "Estimated delivery time including transit (days)" · "delivery_days" · "delivery_days" | onChange {set('delivery_days')} |  |
| 357 | QuoteForm | TextField | "Quotation valid until" · "valid_until" · "valid_until" | type "date" · onChange {set('valid_until')} |  |
| 359 | QuoteForm | TextField | "Payment terms" · "payment_terms" · "payment_terms" | onChange {set('payment_terms')} · optional true |  |
| 362 | QuoteForm | AreaField | "Service terms" · "service_terms" · "service_terms" | onChange {set('service_terms')} · optional true |  |
| 365 | QuoteForm | AreaField | "Notes for the hospital" · "notes" · "notes" | onChange {set('notes')} · optional true |  |
| 375 | QuoteForm | Link | Cancel | to "/supplier/rfqs" |  |
| 377 | QuoteForm | button | Not for us | type "button" · onClick {onDecline} | canDecline |
| 379 | QuoteForm | button | {busy ? 'Sending…' : existing ? 'Update quotation' : 'Send quotation'} | type "submit" · disabled {busy} |  |

## Browser observations

Synthetic sessions with unavailable business reads. Each cell shows the first heading or text excerpt and the count of rendered links, buttons, inputs, selects and textareas in that sample. Counts include shell controls. Auth and supplier profile are simulated. No document overflow was observed at either width.

| Pattern | 390 wide | 1280 wide |
|---|---|---|
| * | We couldnâ€™t find that page · 2 | We couldnâ€™t find that page · 2 |
| / | Equip your hospital, room by room. · 26 | Equip your hospital, room by room. · 26 |
| /account | Account · 30 | Account · 30 |
| /admin | Admin Overview · 27 | Admin Overview · 25 |
| /admin/analytics | Platform Analytics · 40 | Platform Analytics · 38 |
| /admin/audit-logs | Audit Logs (IST) · 33 | Audit Logs (IST) · 31 |
| /admin/categories | Categories · 33 | Categories · 31 |
| /admin/disputes | Disputes & Escalations · 31 | Disputes & Escalations · 29 |
| /admin/hospitals | Hospitals Verification Queue · 32 | Hospitals Verification Queue · 30 |
| /admin/manual | Manual Orders · 33 | Manual Orders · 31 |
| /admin/orders | Platform Orders · 29 | Platform Orders · 27 |
| /admin/orders/:id | Order Detail · 27 | Order Detail · 25 |
| /admin/payouts | Supplier Payouts · 31 | Supplier Payouts · 29 |
| /admin/products | Product Approvals · 33 | Product Approvals · 31 |
| /admin/reports | Admin Reports (IST) · 36 | Admin Reports (IST) · 34 |
| /admin/service | External Equipment Service · 28 | External Equipment Service · 26 |
| /admin/service/:id | le Please wait a little and try again. Try again Return to dashboard · 26 | le Please wait a little and try again. Try again Return to dashboard · 24 |
| /admin/settings | Platform Settings · 27 | Platform Settings · 25 |
| /admin/supplier-performance | Supplier Performance · 37 | Supplier Performance · 35 |
| /admin/suppliers | Suppliers Verification Queue · 32 | Suppliers Verification Queue · 30 |
| /admin/users | Users & Roles · 34 | Users & Roles · 32 |
| /admin/wallet | wait a little and try again. Try again Return to dashboard No records · 27 | wait a little and try again. Try again Return to dashboard No records · 25 |
| /forgot-password | Forgot your password? · 16 | Forgot your password? · 16 |
| /hospital | Service temporarily unavailable · 21 | Service temporarily unavailable · 21 |
| /hospital/cart | Service temporarily unavailable · 22 | Service temporarily unavailable · 22 |
| /hospital/compare | Compare products · 20 | Compare products · 20 |
| /hospital/favorites | Favorites · 22 | Favorites · 22 |
| /hospital/negotiations | Negotiations · 22 | Negotiations · 22 |
| /hospital/negotiations/:id | Service temporarily unavailable · 21 | Service temporarily unavailable · 21 |
| /hospital/orders | Orders · 25 | Orders · 25 |
| /hospital/orders/:id | Service temporarily unavailable · 21 | Service temporarily unavailable · 21 |
| /hospital/reports | Procurement Reports (IST) · 31 | Procurement Reports (IST) · 31 |
| /hospital/rfqs | Hospital RFQs · 25 | Hospital RFQs · 25 |
| /hospital/rfqs/:id | Service temporarily unavailable · 22 | Service temporarily unavailable · 22 |
| /hospital/rfqs/new | Service temporarily unavailable · 22 | Service temporarily unavailable · 22 |
| /hospital/service | Service Tickets · 26 | Service Tickets · 26 |
| /hospital/service/:id | Service temporarily unavailable · 22 | Service temporarily unavailable · 22 |
| /hospital/service/new | Raise New Service / Calibration Ticket · 23 | Raise New Service / Calibration Ticket · 23 |
| /hospital/team | Hospital Team · 22 | Hospital Team · 22 |
| /hospital/transport | Transport conversations · 21 | Transport conversations · 21 |
| /hospital/transport/:id | Service temporarily unavailable · 21 | Service temporarily unavailable · 21 |
| /hospital/transport/new | t Discuss Transport Open a product or your cart to discuss transport. · 19 | port Hospital admin Open a product or your cart to discuss transport. · 19 |
| /hospital/warranty | Warranty · 22 | Warranty · 22 |
| /login | Sign in to HospiBazaar · 19 | Sign in to HospiBazaar · 19 |
| /marketplace | Hospital furniture and medical equipment · 20 | Hospital furniture and medical equipment · 30 |
| /products/:slug | Service temporarily unavailable · 15 | Service temporarily unavailable · 15 |
| /register | Register on HospiBazaar · 17 | Register on HospiBazaar · 17 |
| /register/hospital | Register your hospital · 28 | Register your hospital · 28 |
| /register/supplier | Apply as a supplier · 32 | Apply as a supplier · 32 |
| /reset-password | This link is incomplete · 14 | This link is incomplete · 14 |
| /supplier | Supplier Overview · 36 | Supplier Overview · 36 |
| /supplier/negotiations | Negotiations · 21 | Negotiations · 21 |
| /supplier/negotiations/:id | Service temporarily unavailable · 21 | Service temporarily unavailable · 21 |
| /supplier/orders | Orders & Dispatch · 24 | Orders & Dispatch · 24 |
| /supplier/orders/:id | Service temporarily unavailable · 21 | Service temporarily unavailable · 21 |
| /supplier/products | Products · 24 | Products · 24 |
| /supplier/products/:id | Service temporarily unavailable · 21 | Service temporarily unavailable · 21 |
| /supplier/products/new | Service temporarily unavailable · 21 | Service temporarily unavailable · 21 |
| /supplier/reports | Reports (IST) · 31 | Reports (IST) · 31 |
| /supplier/rfqs | Incoming Hospital RFQs · 21 | Incoming Hospital RFQs · 21 |
| /supplier/rfqs/:id | Service temporarily unavailable · 21 | Service temporarily unavailable · 21 |
| /supplier/service | Service & Calibration Queue · 23 | Service & Calibration Queue · 23 |
| /supplier/service/:id | Service temporarily unavailable · 21 | Service temporarily unavailable · 21 |
| /supplier/transport | Transport conversations · 21 | Transport conversations · 21 |
| /supplier/transport/:id | Service temporarily unavailable · 21 | Service temporarily unavailable · 21 |
| /supplier/verification | Service temporarily unavailable · 25 | Service temporarily unavailable · 25 |
| /supplier/wallet | Service temporarily unavailable · 21 | Service temporarily unavailable · 21 |
| /supplier/warranty | Warranty Claims · 21 | Warranty Claims · 21 |
| /verify-email | This link is incomplete · 14 | This link is incomplete · 14 |
