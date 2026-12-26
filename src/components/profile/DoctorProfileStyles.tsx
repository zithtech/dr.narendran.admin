/**
 * Styles of the "My Profile" pages (DoctorProfilePage and PatientProfilePage): one compact,
 * edge-to-edge page in the app's green (#0f766e), built from bands rather than cards,
 * that fits a laptop screen without scrolling. Everything is scoped to `.dpd`; the Patient
 * profile adds `.ppd` for its own parts.
 */
export function DoctorProfileStyles() {
  return (
    <style>{`
        /* The page runs edge to edge: no padding from the layout's main area while it
           is open (the same approach as the Patient Timeline detail page). */
        .ui-app-right-column .ui-main:has(.dpd) { padding: 0; background: #ffffff; }

        .dpd {
          display: flex;
          flex-direction: column;
          min-height: 100%;
          background: #ffffff;
          color: #0f172a;
        }
        .dpd h1, .dpd h2, .dpd p, .dpd dl, .dpd dd { margin: 0; }

        .dpd-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          min-height: 36px;
          padding: 0 14px;
          border-radius: 10px;
          font-size: 13px;
          font-weight: 600;
          white-space: nowrap;
          cursor: pointer;
          transition: background 0.15s ease, border-color 0.15s ease;
        }
        .dpd-btn-outline { background: #ffffff; border: 1px solid #99f6e4; color: #0f766e; }
        .dpd-btn-outline:hover { background: #f0fdfa; border-color: #5eead4; }
        .dpd-btn-solid { background: #0f766e; border: 1px solid #0f766e; color: #ffffff; }
        .dpd-btn-solid:hover { background: #115e59; border-color: #115e59; }
        .dpd-btn-light { background: #ffffff; border: 1px solid #ffffff; color: #0f766e; }
        .dpd-btn-light:hover { background: #f0fdfa; }
        .dpd-btn-ghost { background: transparent; border: 1px solid rgba(255, 255, 255, 0.35); color: #ffffff; }
        .dpd-btn-ghost:hover { background: rgba(255, 255, 255, 0.12); }

        /* Hero band */
        .dpd-hero {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 14px 24px;
          padding: 16px 24px;
          color: #ffffff;
          background-color: #115e59;
          background-image: radial-gradient(rgba(255, 255, 255, 0.09) 1.5px, transparent 1.5px);
          background-size: 20px 20px;
        }
        .dpd-photo-wrap { position: relative; flex: none; }
        .dpd-photo-ring { width: 96px; height: 96px; padding: 4px; border-radius: 50%; background: #5eead4; box-sizing: border-box; }
        .dpd-photo {
          display: block;
          width: 88px;
          height: 88px;
          border-radius: 50%;
          border: 3px solid #115e59;
          box-sizing: border-box;
          object-fit: cover;
          background: #ccfbf1;
        }
        .dpd-photo.is-default { object-fit: contain; padding: 6px; }
        .dpd-photo-btn,
        .dpd-photo-remove {
          position: absolute;
          display: grid;
          place-items: center;
          border-radius: 50%;
          border: 2px solid #115e59;
          cursor: pointer;
          padding: 0;
        }
        .dpd-photo-btn { right: -2px; bottom: 0; width: 32px; height: 32px; background: #ffffff; color: #0f766e; }
        .dpd-photo-btn:hover { background: #f0fdfa; }
        .dpd-photo-remove { right: -2px; top: 0; width: 26px; height: 26px; background: #ffffff; color: #be123c; }
        .dpd-photo-remove:hover { background: #fff1f2; }
        .dpd-photo-btn:disabled, .dpd-photo-remove:disabled { opacity: 0.7; cursor: wait; }

        .dpd-identity { flex: 999 1 300px; min-width: 0; }
        .dpd-eyebrow { font-size: 12px; font-weight: 600; color: #99f6e4; }
        .dpd-verified {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          margin-top: 2px;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          color: #5eead4;
        }
        .dpd-name-row { display: flex; align-items: center; gap: 8px; margin-top: 2px; }
        .dpd-name { font-size: 26px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.2; color: #ffffff; }
        .dpd-icon-btn {
          display: grid;
          place-items: center;
          width: 30px;
          height: 30px;
          flex: none;
          border-radius: 8px;
          border: 1px solid rgba(255, 255, 255, 0.25);
          background: transparent;
          color: #ccfbf1;
          cursor: pointer;
          padding: 0;
        }
        .dpd-icon-btn:hover { background: rgba(255, 255, 255, 0.12); }
        .dpd-specialization { font-size: 14px; color: #ccfbf1; margin-top: 2px; }
        .dpd-pills { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
        .dpd-pill { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 700; padding: 3px 10px; border-radius: 999px; }
        .dpd-pill-status { background: #ffffff; color: #115e59; }
        .dpd-pill-status.is-inactive { color: #9f1239; }
        .dpd-pill-dot { width: 7px; height: 7px; border-radius: 50%; background: #10b981; }
        .dpd-pill-status.is-inactive .dpd-pill-dot { background: #e11d48; }
        .dpd-pill-linked { background: rgba(255, 255, 255, 0.14); color: #ffffff; font-weight: 600; }

        .dpd-contact {
          flex: 1 1 280px;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding-left: 22px;
          border-left: 1px solid rgba(255, 255, 255, 0.18);
        }
        .dpd-contact-row { display: flex; align-items: center; gap: 12px; }
        .dpd-contact-icon {
          display: grid;
          place-items: center;
          width: 36px;
          height: 36px;
          flex: none;
          border-radius: 10px;
          background: rgba(255, 255, 255, 0.12);
          color: #5eead4;
        }
        .dpd-contact-body { flex: 1; min-width: 0; }
        .dpd-contact-label { font-size: 11.5px; color: #99f6e4; }
        .dpd-contact-value {
          display: block;
          font-size: 14px;
          font-weight: 600;
          color: #ffffff;
          text-decoration: none;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        a.dpd-contact-value:hover { text-decoration: underline; color: #ffffff; }
        .dpd-contact-empty { font-weight: 500; font-style: italic; color: #99f6e4; }
        .dpd-hero-actions { display: flex; flex-direction: column; gap: 8px; flex: none; }
        .dpd-hero .doctor-inline-input { height: 32px; font-size: 13px; border-color: transparent; }
        .dpd-hero .doctor-inline-error { color: #fecdd3; }
        .dpd-hero .doctor-field-micro-label { color: #99f6e4; }
        .dpd-name-editor { max-width: 420px; margin-top: 4px; }

        /* Credentials strip */
        .dpd-creds {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 16px;
          padding: 10px 24px;
          background: #f0fdfa;
          border-bottom: 1px solid #ccfbf1;
        }
        .dpd-cred { display: flex; align-items: center; gap: 10px; min-width: 0; }
        .dpd-cred + .dpd-cred { padding-left: 16px; border-left: 1px solid #99f6e4; }
        .dpd-cred-icon { display: grid; place-items: center; width: 34px; height: 34px; flex: none; border-radius: 50%; background: #ccfbf1; color: #0f766e; }
        .dpd-cred-label { font-size: 11.5px; font-weight: 600; color: #0f766e; }
        .dpd-cred-value { font-size: 14px; font-weight: 700; min-width: 0; }
        .dpd-cred-muted { font-size: 12.5px; font-weight: 500; font-style: italic; color: #64748b; }

        /* Summary beside the weekly schedule */
        .dpd-body { display: flex; flex-wrap: wrap; flex: 1 0 auto; border-bottom: 1px solid #e2e8f0; }
        .dpd-section { padding: 16px 24px; min-width: 0; }
        .dpd-body > .dpd-section:first-child { flex: 1 1 340px; max-width: 420px; border-right: 1px solid #e2e8f0; }
        .dpd-body > .dpd-section:last-child { flex: 999 1 600px; }
        .dpd-section-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
        .dpd-h2 { font-size: 16px; font-weight: 750; letter-spacing: -0.01em; }
        .dpd-h3 { font-size: 15px; font-weight: 750; }
        .dpd-lead { font-size: 12.5px; color: #475569; margin-top: 2px; }

        .dpd-summary { display: flex; flex-direction: column; gap: 12px; }
        .dpd-today { display: flex; align-items: center; gap: 12px; margin-top: 12px; }
        .dpd-today-ring { display: grid; place-items: center; width: 64px; height: 64px; flex: none; border-radius: 50%; background: conic-gradient(#0f766e, #5eead4, #0f766e); }
        .dpd-today-inner { display: grid; place-items: center; width: 50px; height: 50px; border-radius: 50%; background: #ffffff; font-size: 19px; font-weight: 800; color: #0f766e; }
        .dpd-today-label { font-size: 14px; font-weight: 700; }
        .dpd-today-note { font-size: 12px; color: #475569; }
        .dpd-stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border-top: 1px solid #e2e8f0; }
        .dpd-stat { display: flex; align-items: center; gap: 10px; padding: 9px 4px; border-bottom: 1px solid #f1f5f9; min-width: 0; }
        .dpd-stat:nth-child(odd) { padding-right: 12px; border-right: 1px solid #f1f5f9; }
        .dpd-stat:nth-child(even) { padding-left: 12px; }
        .dpd-stat-icon { display: grid; place-items: center; width: 32px; height: 32px; flex: none; border-radius: 9px; }
        .dpd-stat-value { font-size: 19px; font-weight: 800; letter-spacing: -0.01em; line-height: 1.15; }
        .dpd-stat-label { font-size: 11.5px; color: #475569; }

        /* Weekly schedule */
        .dpd .doctor-slot-inline-form { margin-bottom: 12px; padding: 10px 12px; border-color: #ccfbf1; background: #f8fafc; }
        .dpd .doctor-slot-save-btn,
        .dpd .doctor-inline-save-btn { background: #0f766e; box-shadow: none; }
        .dpd .doctor-slot-save-btn:hover,
        .dpd .doctor-inline-save-btn:hover { background: #115e59; }
        .dpd .doctor-inline-input:focus,
        .dpd .doctor-custom-time-input:focus { border-color: #0f766e; box-shadow: 0 0 0 3px rgba(15, 118, 110, 0.18); }
        .dpd-week { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); border-top: 3px solid #0f766e; }
        .dpd-day { display: flex; flex-direction: column; gap: 6px; min-width: 0; min-height: 150px; padding: 10px 6px; border-right: 1px solid #e2e8f0; }
        .dpd-day:first-child { border-left: 1px solid #e2e8f0; }
        .dpd-day.is-off { background: repeating-linear-gradient(135deg, #f8fafc 0 8px, #f1f5f9 8px 16px); }
        .dpd-day-head { display: flex; align-items: baseline; justify-content: space-between; gap: 4px; }
        .dpd-day-name { font-size: 13px; font-weight: 700; text-transform: lowercase; }
        .dpd-day-name::first-letter { text-transform: uppercase; }
        .dpd-day.is-off .dpd-day-name { color: #64748b; }
                .dpd-day-off { margin-top: 10px; text-align: center; font-size: 12.5px; font-weight: 600; color: #64748b; }
        .dpd-slot { position: relative; padding: 6px 7px 26px; border-radius: 8px; background: #ccfbf1; color: #115e59; }
        .dpd-slot-time { display: block; font-size: 11.5px; font-weight: 700; white-space: nowrap; letter-spacing: -0.01em; }
        .dpd-slot-branch { display: block; font-size: 11px; overflow-wrap: break-word; }
        .dpd-slot-delete {
          position: absolute;
          bottom: 5px;
          right: 5px;
          display: grid;
          place-items: center;
          width: 18px;
          height: 18px;
          border: 0;
          border-radius: 5px;
          background: #ffffff;
          color: #0f766e;
          cursor: pointer;
          padding: 0;
        }
        .dpd-slot-delete:hover { background: #fff1f2; color: #be123c; }
        .dpd-day-add {
          margin-top: auto;
          min-height: 30px;
          border-radius: 8px;
          border: 1px dashed #5eead4;
          background: transparent;
          color: #0f766e;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }
        .dpd-day-add:hover { background: #f0fdfa; }
        .dpd-empty {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 6px;
          min-height: 150px;
          border-top: 3px solid #0f766e;
          background: #f8fafc;
          color: #475569;
          font-size: 13px;
          text-align: center;
        }

        /* Hospital and media: one short row */
        .dpd-bottom { display: flex; flex-wrap: wrap; }
        .dpd-bottom > section { padding: 12px 24px 14px; min-width: 0; }
        .dpd-hospital { flex: 999 1 640px; }
        .dpd-media { flex: 0 1 320px; background: #f8fafc; border-left: 1px solid #e2e8f0; }
        .dpd-fact-label { font-size: 11.5px; color: #64748b; }
        .dpd-hospital { display: flex; flex-direction: column; gap: 8px; }
        .dpd-bottom > section.dpd-hospital { padding-top: 10px; padding-bottom: 10px; }
        .dpd-place-head { display: flex; align-items: center; gap: 10px; }
        .dpd-place-head > div { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; }
        .dpd-place-head .dpd-lead { margin-top: 0; }
        .dpd-place-badge { display: grid; place-items: center; width: 28px; height: 28px; flex: none; border-radius: 10px; background: #0f766e; color: #ffffff; }
        .dpd-places {
          display: grid;
          min-width: 0;
          grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.7fr) minmax(0, 1.5fr);
          border: 1px solid #ccfbf1;
          border-radius: 10px;
          background: #f8fffe;
        }
        .dpd-place { display: flex; align-items: center; gap: 9px; min-width: 0; padding: 7px 12px; }
        .dpd-place + .dpd-place { border-left: 1px solid #ccfbf1; }
        .dpd-place-icon { display: grid; place-items: center; width: 26px; height: 26px; flex: none; border-radius: 50%; background: #ccfbf1; color: #0f766e; }
        .dpd-place-body { min-width: 0; }
        .dpd-place-value {
          font-size: 13px;
          font-weight: 600;
          line-height: 1.35;
          color: #0f172a;
          overflow-wrap: break-word;
        }
        .dpd-place-map { display: inline-flex; align-items: center; gap: 3px; margin-left: 8px; font-size: 11.5px; white-space: nowrap; font-weight: 600; color: #0f766e; }
        .dpd-place-map:hover { color: #115e59; text-decoration: underline; }
        .dpd-media-row { display: flex; align-items: center; gap: 10px; margin-top: 2px; }
        .dpd-media-play { display: grid; place-items: center; width: 30px; height: 30px; flex: none; border-radius: 50%; background: #0f766e; color: #ffffff; }
        .dpd-media-link { flex: 1; min-width: 0; font-size: 13.5px; font-weight: 600; color: #0f172a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .dpd-media-open { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; font-weight: 600; color: #0f766e; }
        .dpd-media-open:hover { color: #115e59; }

        @media (max-width: 1100px) {
          .dpd-creds { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .dpd-cred:nth-child(3) { padding-left: 0; border-left: 0; }
          .dpd-body > .dpd-section:first-child { max-width: none; border-right: 0; border-bottom: 1px solid #e2e8f0; }
          .dpd-hero-actions { flex-direction: row; }
        }
        @media (max-width: 760px) {
          .dpd-hero, .dpd-creds, .dpd-section, .dpd-bottom > section { padding-left: 14px; padding-right: 14px; }
          .dpd-contact { padding-left: 0; border-left: 0; }
          .dpd-creds { grid-template-columns: minmax(0, 1fr); }
          .dpd-cred + .dpd-cred { padding-left: 0; border-left: 0; }
          .dpd-week { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .dpd-day { border-bottom: 1px solid #e2e8f0; }
          .dpd-media { border-left: 0; border-top: 1px solid #e2e8f0; }
          .dpd-places { grid-template-columns: minmax(0, 1fr); }
          .dpd-place + .dpd-place { border-left: 0; border-top: 1px solid #ccfbf1; }
          .dpd-name { font-size: 22px; }
        }

        /* Doctor page, single view: compact bands, and on desktop the page is held to the
           screen; a very full week scrolls inside the schedule grid instead of the page. */
        .dpd:not(.ppd) .dpd-hero { padding: 10px 24px; gap: 10px 24px; }
        .dpd:not(.ppd) .dpd-photo-ring { width: 84px; height: 84px; }
        .dpd:not(.ppd) .dpd-photo-ring .dpd-photo { width: 76px; height: 76px; }
        .dpd:not(.ppd) .dpd-name { font-size: 24px; }
        .dpd:not(.ppd) .dpd-creds { padding-top: 7px; padding-bottom: 7px; }
        .dpd:not(.ppd) .dpd-section { padding: 10px 24px; }
        .dpd:not(.ppd) .dpd-h2 { display: inline; margin-right: 8px; font-size: 15px; }
        .dpd:not(.ppd) .dpd-lead { display: inline; font-size: 12px; }
        .dpd:not(.ppd) .dpd-section-head { margin-bottom: 8px; }
        .dpd:not(.ppd) .dpd-summary { gap: 6px; }
        .dpd:not(.ppd) .dpd-today { margin-top: 8px; gap: 10px; }
        .dpd:not(.ppd) .dpd-today-ring { width: 50px; height: 50px; }
        .dpd:not(.ppd) .dpd-today-inner { width: 40px; height: 40px; font-size: 16px; }
        .dpd:not(.ppd) .dpd-stat { padding: 5px 4px; }
        .dpd:not(.ppd) .dpd-stat-icon { width: 28px; height: 28px; }
        .dpd:not(.ppd) .dpd-stat-value { font-size: 17px; }
        .dpd:not(.ppd) .dpd-day { min-height: 0; gap: 5px; padding: 7px 5px; }
        .dpd:not(.ppd) .dpd-slot { padding: 5px 7px; }
        .dpd:not(.ppd) .dpd-slot-branch { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .dpd:not(.ppd) .dpd-slot-delete { top: 4px; bottom: auto; right: 4px; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.18); }
        @media (hover: hover) {
          .dpd:not(.ppd) .dpd-slot-delete { opacity: 0; transition: opacity 0.12s ease; }
          .dpd:not(.ppd) .dpd-slot:hover .dpd-slot-delete,
          .dpd:not(.ppd) .dpd-slot:focus-within .dpd-slot-delete,
          .dpd:not(.ppd) .dpd-slot-delete:disabled { opacity: 1; }
        }
        .dpd:not(.ppd) .dpd-day-add { min-height: 24px; font-size: 11.5px; }
        .dpd:not(.ppd) .dpd-day-off { margin-top: 6px; }
        .dpd:not(.ppd) .dpd-bottom > section.dpd-hospital,
        .dpd:not(.ppd) .dpd-bottom > section { padding-top: 8px; padding-bottom: 8px; }
        .dpd:not(.ppd) .dpd-place { padding: 5px 12px; }
        @media (min-width: 1000px) and (min-height: 560px) {
          .ui-app-right-column .ui-main:has(.dpd:not(.ppd)) { overflow: hidden; }
          .dpd:not(.ppd) { flex: 1 1 auto; min-height: 0; height: 100%; overflow: hidden; }
          .dpd:not(.ppd) > .dpd-hero, .dpd:not(.ppd) > .dpd-creds, .dpd:not(.ppd) > .dpd-bottom { flex: none; }
          .dpd:not(.ppd) > .dpd-body { flex: 1 1 auto; min-height: 0; flex-wrap: nowrap; }
          .dpd:not(.ppd) > .dpd-body > .dpd-section { display: flex; flex-direction: column; min-height: 0; overflow-y: auto; scrollbar-width: thin; }
          .dpd:not(.ppd) > .dpd-body > .dpd-section > * { flex: none; }
        }

        /* ── Patient "My Profile" (PatientProfilePage) uses the same bands, plus: ── */
        .ppd-contact-note { margin: 0; font-size: 11px; color: #99f6e4; }
        .ppd-health { grid-template-columns: repeat(5, minmax(0, 1fr)); }
        .ppd .dpd-body > .dpd-section:first-child { max-width: 520px; }
        .ppd .dpd-body > .dpd-section:only-child { max-width: none; border-right: 0; }
        .ppd-stats { list-style: none; margin: 12px 0 0; padding: 0; }
        .ppd-stat-note { font-size: 11px; line-height: 1.3; color: #64748b; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
        .ppd-error { margin-top: 12px; padding: 10px 12px; border-radius: 8px; background: #fff1f2; color: #be123c; font-size: 12.5px; }
        .ppd-notice { display: flex; gap: 10px; align-items: flex-start; padding: 12px 14px; margin-bottom: 12px; border-radius: 10px; background: #fffbeb; color: #b45309; }
        .ppd-notice-title { font-size: 14px; font-weight: 700; color: #92400e; }
        .ppd-upcoming { list-style: none; margin: 0; padding: 0; border-top: 3px solid #0f766e; }
        .ppd-appt { display: flex; align-items: center; gap: 12px; padding: 9px 4px; border-bottom: 1px solid #f1f5f9; }
        .ppd-appt-icon { display: grid; place-items: center; width: 32px; height: 32px; flex: none; border-radius: 50%; background: #ccfbf1; color: #0f766e; }
        .ppd-appt-body { flex: 1; min-width: 0; }
        .ppd-appt-doctor { font-size: 13.5px; font-weight: 700; color: #0f172a; }
        .ppd-appt-place { font-size: 12px; color: #64748b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .ppd-appt-when { display: inline-flex; align-items: center; gap: 6px; flex: none; padding: 5px 10px; border-radius: 999px; background: #f0fdfa; border: 1px solid #99f6e4; color: #115e59; font-size: 12px; font-weight: 600; }
        .ppd-empty { min-height: 120px; }


        @media (max-width: 1100px) {
          .ppd-health { grid-template-columns: repeat(3, minmax(0, 1fr)); }
          .ppd-health .dpd-cred:nth-child(4) { padding-left: 0; border-left: 0; }
          .ppd .dpd-body > .dpd-section:first-child { max-width: none; }
        }
        @media (max-width: 760px) {
          .ppd-health { grid-template-columns: minmax(0, 1fr); }
        }

        /* Compact patient page: everything fits one laptop screen without scrolling. */
        .ppd .dpd-hero { padding: 10px 24px; gap: 10px 24px; }
        .ppd .dpd-photo-ring { width: 84px; height: 84px; }
        .ppd .dpd-photo-ring .dpd-photo { width: 76px; height: 76px; }
        .ppd-contact-note { white-space: nowrap; }
        .ppd .dpd-creds { padding-top: 7px; padding-bottom: 7px; }
        .ppd .dpd-section { padding: 10px 24px; }
        .ppd .dpd-h2 { display: inline; margin-right: 8px; font-size: 15px; }
        .ppd .dpd-lead { display: inline; font-size: 12px; }
        .ppd .dpd-section-head { margin-bottom: 8px; }
        .ppd .dpd-body > .dpd-section:first-child { flex: 3 1 560px; max-width: none; }
        .ppd .dpd-body > .dpd-section:last-child { flex: 2 1 340px; }
        .ppd .ppd-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); margin-top: 8px; }
        .ppd .ppd-stats .dpd-stat { padding: 6px 10px; border-right: 1px solid #f1f5f9; }
        .ppd .ppd-stats .dpd-stat:nth-child(3n + 1) { padding-left: 2px; }
        .ppd .ppd-stats .dpd-stat:nth-child(3n) { border-right: 0; }
        .ppd .dpd-stat-value { font-size: 17px; }
        .ppd .ppd-stat-note { display: block; white-space: nowrap; text-overflow: ellipsis; }
        .ppd-upcoming { max-height: 132px; overflow-y: auto; }
        .ppd-appt { padding: 6px 4px; }
        .ppd-empty { min-height: 90px; }


        @media (max-width: 1100px) {
          .ppd-health { grid-template-columns: repeat(5, minmax(0, 1fr)); }
          .ppd-health .dpd-cred:nth-child(4) { padding-left: 12px; border-left: 1px solid #99f6e4; }
          .ppd-health .dpd-cred + .dpd-cred { padding-left: 12px; }
        }
        @media (max-width: 900px) {
          .ppd-health { grid-template-columns: repeat(3, minmax(0, 1fr)); }
          .ppd .ppd-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .ppd .ppd-contact-note { white-space: normal; }
        }
        @media (max-width: 760px) {
          .ppd-health { grid-template-columns: minmax(0, 1fr); }
        }
        /* Record sections in the Doctor page's "Hospital & Clinic Assignment" style: a badge with
           the title and subtitle in one line, then the fields in one slim strip with dividers. */
        .ppd-details { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); flex: 1 0 auto; border-top: 1px solid #e2e8f0; background: #ffffff; }
        .ppd-details > .doctor-view-card { display: flex; flex-direction: column; gap: 6px; min-width: 0; padding: 8px 24px; border: 0; border-radius: 0; box-shadow: none; background: transparent; }
        .ppd-details > .doctor-view-card:nth-child(1) { order: 1; }
        .ppd-details > .doctor-view-card:nth-child(2) { order: 3; }
        .ppd-details > .doctor-view-card:nth-child(4) { order: 4; }
        .ppd-details > .doctor-view-card:nth-child(3) { order: 2; }
        .ppd-details > .doctor-view-card:nth-child(n + 2) { padding-left: 12px; }
        .ppd-details > .doctor-view-card:nth-child(2) { padding-left: 24px; padding-top: 2px; }
        .ppd-details > .doctor-view-card:nth-child(4) { padding-top: 2px; }
        .ppd-details > .doctor-view-card:nth-child(3), .ppd-details > .doctor-view-card:nth-child(4) { padding-right: 24px; }
        .ppd-details .doctor-view-header { align-items: center; gap: 10px; min-height: 0; margin: 0; padding: 0; border: 0; background: none; }
        .ppd-details .doctor-view-header > div:not(.doctor-view-badge) { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; min-width: 0; }
        .ppd-details .doctor-view-badge { display: grid; place-items: center; flex: none; width: 28px; height: 28px; padding: 0; border: 0 !important; border-radius: 10px; }
        .ppd-details .doctor-view-title { font-size: 15px; font-weight: 750; color: #0f172a; }
        .ppd-details .doctor-view-subtitle { font-size: 12.5px; color: #475569; }
        .ppd-details .doctor-add-slot-btn { flex: none; margin-left: auto; min-height: 28px; padding: 0 11px; border-radius: 10px; font-size: 12px; font-weight: 600; background: #ffffff; border: 1px solid #99f6e4; color: #0f766e; box-shadow: none; }
        .ppd-details .doctor-add-slot-btn:hover { background: #f0fdfa; border-color: #5eead4; }
        .ppd-details > .doctor-view-card > .doctor-grid-2col { display: grid; grid-template-columns: none; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); align-items: stretch; gap: 1px; overflow: hidden; border: 1px solid #ccfbf1; border-radius: 10px; background: #ccfbf1; }
        .ppd-details > .doctor-view-card:nth-child(2) > .doctor-grid-2col { grid-auto-flow: row; grid-template-columns: repeat(3, minmax(0, 1fr)); }
        .ppd-details > .doctor-view-card:nth-child(2) > .doctor-grid-2col > .doctor-info-field:last-child { grid-column: span 2; }
        .ppd-details .doctor-info-field { min-width: 0; padding: 6px 12px; background: #f8fffe; }
        .ppd-details .doctor-info-field:has(.doctor-info-icon) { display: grid; grid-template-columns: 26px minmax(0, 1fr); column-gap: 9px; row-gap: 1px; align-items: center; align-content: center; }
        .ppd-details .doctor-info-icon { grid-row: 1 / span 2; display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; background: #ccfbf1; color: #0f766e; }
        .ppd-details .doctor-info-label { font-size: 11.5px; font-weight: 500; letter-spacing: 0; text-transform: none; color: #64748b; }
        .ppd-details .doctor-info-value { font-size: 13px; font-weight: 600; line-height: 1.35; color: #0f172a; overflow-wrap: break-word; }
        .ppd-details .doctor-info-value > span[style] { font-size: 12px !important; font-weight: 500; }
        .ppd-details .doctor-slot-inline-form { margin: 0; padding: 10px; gap: 8px; }
        .ppd-details .doctor-slot-inline-form .doctor-grid-2col { grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px 10px; }
        .ppd-details .doctor-custom-time-input { width: 100%; box-sizing: border-box; }
        .ppd-details .doctor-custom-time-input:focus { border-color: #0f766e; box-shadow: 0 0 0 3px rgba(15, 118, 110, 0.18); }
        .ppd-details .doctor-slot-save-btn { background: #0f766e; box-shadow: none; }
        .ppd-details .doctor-slot-save-btn:hover { background: #115e59; }
        @media (max-width: 1000px) {
          .ppd-details { grid-template-columns: minmax(0, 1fr); }
          .ppd-details > .doctor-view-card, .ppd-details > .doctor-view-card:nth-child(n) { padding: 8px 24px; }
        }
        @media (max-width: 640px) {
          .ppd-details > .doctor-view-card > .doctor-grid-2col, .ppd-details > .doctor-view-card:nth-child(2) > .doctor-grid-2col { grid-auto-flow: row; grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .ppd-details > .doctor-view-card:nth-child(2) > .doctor-grid-2col > .doctor-info-field:last-child { grid-column: auto; }
          .ppd-details > .doctor-view-card, .ppd-details > .doctor-view-card:nth-child(n) { padding: 8px 14px; }
        }
      `}</style>
  );
}
