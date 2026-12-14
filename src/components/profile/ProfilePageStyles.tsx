/**
 * Styles of the "My Profile" pages, shared by the Doctor and Patient profiles so both
 * keep the same design. Rendered by the page, so they only apply while it is open.
 */
export function ProfilePageStyles() {
  return (
    <style>{`
        .doctor-profile-container {
          padding: 24px 28px;
          max-width: 1400px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: 22px;
        }
        .doctor-profile-topbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 16px;
          padding-bottom: 18px;
          border-bottom: 1px solid #e2e8f0;
        }
        .doctor-profile-title {
          font-size: 23px;
          font-weight: 800;
          color: #0f172a;
          margin: 0;
          letter-spacing: -0.015em;
        }
        .doctor-profile-subtitle {
          font-size: 13px;
          color: #64748b;
          margin: 4px 0 0;
        }
        .doctor-topbar-actions {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .doctor-topbar-secondary-btn {
          height: 38px;
          padding: 0 16px;
          background: #ffffff;
          color: #334155;
          border: 1px solid #cbd5e1;
          border-radius: 9999px;
          font-size: 12.5px;
          font-weight: 600;
          display: inline-flex;
          align-items: center;
          gap: 6.5px;
          cursor: pointer;
          transition: all 0.15s ease;
          box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
        }
        .doctor-topbar-secondary-btn:hover {
          background: #f8fafc;
          border-color: #94a3b8;
          transform: translateY(-1px);
        }

        /* ── Split Layout matching Doctor Drawer ── */
        .doctor-drawer-split {
          display: grid;
          grid-template-columns: 330px minmax(0, 1fr);
          gap: 24px;
          align-items: start;
        }
        @media (max-width: 980px) {
          .doctor-drawer-split {
            grid-template-columns: 1fr;
          }
        }
        .doctor-drawer-left {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .doctor-drawer-right {
          display: flex;
          flex-direction: column;
          gap: 16px;
          min-width: 0;
        }

        /* ── Doctor Reference Card (Left Side) ── */
        .doctor-ref-card {
          background: #ffffff;
          border-radius: 16px;
          border: 1px solid #e2e8f0;
          overflow: hidden;
          box-shadow: 0 2px 12px rgba(15, 23, 42, 0.04), 0 1px 3px rgba(15, 23, 42, 0.02);
          transition: border-color 0.15s ease;
        }
        .doctor-card-photo-hero {
          width: 100%;
          height: 230px;
          min-height: 210px;
          position: relative;
          background: #ffffff;
          overflow: hidden;
          border-bottom: none;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: flex-end;
          padding: 14px 16px 36px;
        }
        .doctor-card-photo {
          max-width: 100%;
          width: auto;
          height: 100%;
          max-height: 180px;
          object-fit: contain;
          object-position: bottom center;
          display: block;
          margin: 0 auto;
          filter: drop-shadow(0 4px 10px rgba(15, 23, 42, 0.08));
        }
        .doctor-card-photo.doctor-card-photo-default {
          max-width: 100%;
          width: auto;
          height: 100%;
          max-height: 180px;
          object-fit: contain;
          object-position: bottom center;
          padding: 0;
          margin: 0 auto;
        }
        .doctor-photo-actions-overlay {
          position: absolute;
          top: 10px;
          right: 10px;
          display: flex;
          align-items: center;
          gap: 6px;
          z-index: 3;
        }
        .doctor-photo-btn {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 4.5px 10px;
          border-radius: 9999px;
          background: rgba(15, 23, 42, 0.88);
          backdrop-filter: blur(8px);
          color: #ffffff;
          font-size: 11px;
          font-weight: 600;
          border: 1px solid rgba(255, 255, 255, 0.25);
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .doctor-photo-btn:hover {
          background: #0f172a;
          transform: translateY(-1px);
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
        }
        .doctor-photo-remove-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 27px;
          height: 27px;
          border-radius: 9999px;
          background: rgba(239, 68, 68, 0.92);
          backdrop-filter: blur(8px);
          color: #ffffff;
          border: 1px solid rgba(255, 255, 255, 0.25);
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15);
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .doctor-photo-remove-btn:hover {
          background: #dc2626;
          transform: translateY(-1px);
        }
        .doctor-card-photo-badge {
          position: absolute;
          bottom: 8px;
          left: 50%;
          transform: translateX(-50%);
          display: inline-flex;
          align-items: center;
          gap: 5.5px;
          padding: 3.5px 11px;
          border-radius: 9999px;
          background: rgba(255, 255, 255, 0.96);
          backdrop-filter: blur(6px);
          color: #1d4ed8;
          font-size: 10.5px;
          font-weight: 650;
          z-index: 2;
          border: 1px solid rgba(191, 219, 254, 0.85);
          box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
          white-space: nowrap;
        }
        .doctor-card-body {
          padding: 16px 20px 22px;
        }
        .doctor-card-name-block {
          text-align: center;
        }
        .doctor-name-display-group {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
        }
        .doctor-card-name {
          font-size: 20px;
          font-weight: 750;
          color: #0c2340;
          margin: 0;
          letter-spacing: -0.015em;
          line-height: 1.25;
        }
        .doctor-inline-edit-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 25px;
          height: 25px;
          border-radius: 6px;
          border: 1px solid #e2e8f0;
          background: #f8fafc;
          color: #64748b;
          cursor: pointer;
          transition: all 0.15s ease;
          flex-shrink: 0;
        }
        .doctor-inline-edit-btn:hover {
          background: #eff6ff;
          border-color: #bfdbfe;
          color: #2563eb;
        }
        .doctor-section-icon-badge {
          width: 24px;
          height: 24px;
          border-radius: 6px;
          display: grid;
          place-items: center;
          flex-shrink: 0;
        }
        .doctor-inline-field-edit-btn {
          margin-left: auto;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 22px;
          height: 22px;
          border-radius: 5px;
          border: 1px solid transparent;
          background: transparent;
          color: #94a3b8;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .doctor-inline-field-edit-btn:hover {
          background: #eff6ff;
          border-color: #bfdbfe;
          color: #2563eb;
        }

        /* ── Inline Micro Editors ── */
        .doctor-inline-editor {
          display: flex;
          flex-direction: column;
          gap: 4px;
          width: 100%;
        }
        .doctor-field-micro-label {
          font-size: 10.5px;
          font-weight: 650;
          color: #475569;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          text-align: left;
          margin-bottom: 3px;
          display: block;
        }
        .doctor-inline-input-row {
          display: flex;
          align-items: center;
          gap: 5px;
          width: 100%;
        }
        .doctor-inline-input {
          flex: 1;
          min-width: 0;
          height: 32px;
          padding: 5px 9px;
          font-size: 12.5px;
          border: 1px solid #cbd5e1;
          border-radius: 7px;
          background: #ffffff;
          color: #0f172a;
          outline: none;
          transition: all 0.15s ease;
        }
        .doctor-inline-input:focus {
          border-color: #2563eb;
          box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.15);
        }
        .doctor-inline-input.is-invalid {
          border-color: #ef4444;
        }
        .doctor-inline-save-btn {
          width: 32px;
          height: 32px;
          border-radius: 7px;
          background: #16a34a;
          color: #ffffff;
          border: none;
          display: grid;
          place-items: center;
          cursor: pointer;
          flex-shrink: 0;
          transition: background 0.15s ease;
        }
        .doctor-inline-save-btn:hover {
          background: #15803d;
        }
        .doctor-inline-cancel-btn {
          width: 32px;
          height: 32px;
          border-radius: 7px;
          background: #f1f5f9;
          color: #475569;
          border: 1px solid #e2e8f0;
          display: grid;
          place-items: center;
          cursor: pointer;
          flex-shrink: 0;
          transition: all 0.15s ease;
        }
        .doctor-inline-cancel-btn:hover {
          background: #e2e8f0;
          color: #0f172a;
        }
        .doctor-inline-error {
          font-size: 11px;
          color: #ef4444;
          text-align: left;
        }

        .doctor-card-status-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 11px;
          font-weight: 600;
          padding: 2.5px 9px;
          border-radius: 6px;
          background: #f0fdf4;
          border: 1px solid #bbf7d0;
          color: #166534;
        }
        .doctor-status-dot {
          width: 6.5px;
          height: 6.5px;
          border-radius: 50%;
          background: #94a3b8;
        }
        .doctor-status-dot.is-active {
          background: #22c55e;
          box-shadow: 0 0 0 2px rgba(34, 197, 94, 0.2);
        }
        .doctor-card-divider {
          height: 1px;
          background: #f1f5f9;
          margin: 12px 0;
        }
        .doctor-card-section {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .doctor-card-section-head {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .doctor-card-section-title {
          font-size: 12.5px;
          font-weight: 700;
          color: #0c2340;
        }
        .doctor-card-cred-list {
          display: flex;
          flex-direction: column;
          gap: 7px;
          margin-top: 8px;
          padding-left: 32px;
        }
        .doctor-card-cred-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
        }
        .doctor-card-cred-label {
          font-size: 11.5px;
          color: #64748b;
          font-weight: 500;
          flex-shrink: 0;
        }
        .doctor-card-cred-val {
          font-size: 12px;
          color: #0f172a;
          text-align: right;
          word-break: break-word;
        }
        .doctor-qual-tags-container,
        .doctor-qual-val-container {
          display: flex;
          flex-wrap: wrap;
          gap: 4px;
          justify-content: flex-end;
          max-width: 220px;
          background: transparent;
          border: none;
        }
        .doctor-qual-pill,
        .doctor-qual-text {
          font-size: 12px;
          font-weight: 600;
          color: #1d4ed8;
          background: transparent;
          border: none;
          line-height: 1.35;
          word-break: break-word;
        }
        .doctor-qual-more-btn {
          display: inline-flex;
          align-items: center;
          padding: 0;
          border-radius: 0;
          font-size: 11.5px;
          font-weight: 600;
          color: #2563eb;
          background: transparent;
          border: none;
          cursor: pointer;
          white-space: nowrap;
          line-height: 1.35;
          text-decoration: underline;
          text-underline-offset: 2px;
          transition: color 0.15s ease;
        }
        .doctor-qual-more-btn:hover {
          color: #1d4ed8;
          background: transparent;
        }
        .doctor-qual-less-btn {
          display: inline-flex;
          align-items: center;
          padding: 0;
          border-radius: 0;
          font-size: 11px;
          font-weight: 500;
          color: #64748b;
          background: transparent;
          border: none;
          cursor: pointer;
          line-height: 1.35;
          text-decoration: underline;
          text-underline-offset: 2px;
        }
        .doctor-qual-less-btn:hover {
          color: #334155;
          background: transparent;
        }
        .doctor-card-reg-pill {
          font-size: 11px;
          font-weight: 700;
          color: #1d4ed8;
          background: #eff6ff;
          border: 1px solid #bfdbfe;
          padding: 1.5px 7px;
          border-radius: 4px;
        }
        .doctor-card-section-text {
          font-size: 12px;
          color: #334155;
          line-height: 1.5;
        }
        .doctor-card-link {
          color: #1d4ed8;
          text-decoration: none;
          font-weight: 500;
          word-break: break-all;
        }
        .doctor-card-link:hover {
          text-decoration: underline;
        }
        .doctor-card-account-pill {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 11px;
          font-weight: 600;
          padding: 2.5px 8px;
          border-radius: 6px;
          background: #f0fdf4;
          border: 1px solid #bbf7d0;
          color: #166534;
        }
        .doctor-card-actions {
          margin-top: 16px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 9px;
          width: 100%;
        }
        .doctor-card-secondary-btn {
          width: 100%;
          height: 36px;
          background: #ffffff;
          color: #1d4ed8;
          border: 1px solid #bfdbfe;
          border-radius: 9999px;
          font-size: 12px;
          font-weight: 600;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .doctor-card-secondary-btn:hover {
          background: #f8fafc;
          border-color: #93c5fd;
        }

        /* ── Top Split Section: Counts Left, Schedule Right ── */
        .doctor-right-top-split {
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(0, 1.12fr);
          gap: 16px;
          align-items: stretch;
        }
        @media (max-width: 980px) {
          .doctor-right-top-split {
            grid-template-columns: 1fr;
          }
        }
        .doctor-counts-card {
          gap: 12px;
          height: 100%;
          min-width: 0;
          overflow: hidden;
        }
        .doctor-schedule-card {
          gap: 12px;
          height: 100%;
          min-width: 0;
          overflow: hidden;
        }
        .doctor-counts-list {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .doctor-count-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 6.5px 12px;
          border-radius: 8px;
          background: #f8fafc;
          border: 1px solid #f1f5f9;
          transition: all 0.15s ease;
          min-height: 35px;
        }
        .doctor-count-row:hover {
          background: #ffffff;
          border-color: #e2e8f0;
          box-shadow: 0 1px 3px rgba(37, 99, 235, 0.04);
        }
        .doctor-count-row.is-active-row {
          background: #ffffff;
          border-color: #dbeafe;
          box-shadow: 0 1px 3px rgba(37, 99, 235, 0.04);
        }
        .doctor-count-row-left {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;
        }
        .doctor-count-icon-badge {
          width: 22px;
          height: 22px;
          border-radius: 6px;
          display: grid;
          place-items: center;
          flex-shrink: 0;
          border: 1px solid transparent;
        }
        .doctor-count-label {
          font-size: 11.5px;
          font-weight: 600;
          color: #334155;
          line-height: 1.2;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .doctor-count-pill {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 24px;
          height: 21px;
          padding: 0 8px;
          border-radius: 9999px;
          font-size: 11.5px;
          font-weight: 700;
          font-feature-settings: 'tnum';
          border: 1px solid transparent;
          flex-shrink: 0;
        }

        /* ── Right Side Enhanced Cards ── */
        .doctor-view-card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 14px;
          padding: 18px 20px;
          display: flex;
          flex-direction: column;
          gap: 14px;
          box-shadow: 0 2px 8px rgba(15, 23, 42, 0.03);
          transition: all 0.15s ease;
        }
        .doctor-view-card:hover {
          border-color: #cbd5e1;
          box-shadow: 0 4px 14px rgba(15, 23, 42, 0.06);
        }
        .doctor-view-header {
          display: flex;
          align-items: center;
          gap: 12px;
          padding-bottom: 12px;
          border-bottom: 1px solid #f1f5f9;
          min-height: 44px;
        }
        .doctor-view-badge {
          width: 34px;
          height: 34px;
          border-radius: 9px;
          border: 1px solid transparent;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          margin: 0;
        }
        .doctor-view-title {
          font-size: 14px;
          font-weight: 750;
          color: #0f172a;
          margin: 0;
          letter-spacing: -0.01em;
        }
        .doctor-view-subtitle {
          font-size: 11.5px;
          color: #64748b;
          margin-top: 1.5px;
        }

        /* ── Enhanced Add Schedule Button & Dropdown UI ── */
        .doctor-add-slot-btn {
          margin-left: auto;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          background: #f0fdf4;
          border: 1px solid #bbf7d0;
          color: #166534;
          font-size: 11.5px;
          font-weight: 650;
          padding: 4px 11px;
          border-radius: 9999px;
          cursor: pointer;
          transition: all 0.15s ease;
          box-shadow: 0 1px 2px rgba(22, 101, 52, 0.08);
        }
        .doctor-add-slot-btn:hover {
          background: #dcfce7;
          border-color: #86efac;
          transform: translateY(-1px);
        }

        .doctor-slot-inline-form {
          padding: 14px 16px;
          background: linear-gradient(180deg, #f8fafc 0%, #ffffff 100%);
          border: 1px solid #e2e8f0;
          border-radius: 10px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          box-shadow: 0 2px 6px rgba(15, 23, 42, 0.04);
        }
        .doctor-slot-form-title {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 12px;
          font-weight: 700;
          color: #0f172a;
        }
        .doctor-slot-form-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(115px, 1fr));
          gap: 10px;
        }
        .doctor-form-field {
          display: flex;
          flex-direction: column;
        }

        /* ── Modern Dropdown Styling with Custom Chevron ── */
        .doctor-dropdown-wrapper {
          position: relative;
          width: 100%;
          display: flex;
          align-items: center;
        }
        .doctor-custom-select {
          width: 100%;
          height: 34px;
          padding: 5px 28px 5px 10px;
          font-size: 12px;
          font-weight: 500;
          color: #0f172a;
          background: #ffffff;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          outline: none;
          cursor: pointer;
          appearance: none;
          -webkit-appearance: none;
          transition: all 0.15s ease;
          box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
        }
        .doctor-custom-select:hover {
          border-color: #94a3b8;
        }
        .doctor-custom-select:focus {
          border-color: #2563eb;
          box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.14);
        }
        .doctor-dropdown-chevron {
          position: absolute;
          right: 9px;
          pointer-events: none;
          color: #64748b;
          transition: transform 0.15s ease;
        }

        /* ── Modern Time Input Styling ── */
        .doctor-time-input-wrapper {
          position: relative;
          width: 100%;
        }
        .doctor-custom-time-input {
          width: 100%;
          height: 38px;
          padding: 8px 11px;
          font-size: 13px;
          font-weight: 500;
          color: #0f172a;
          background: #ffffff;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          outline: none;
          transition: all 0.15s ease;
          box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
        }
        .doctor-custom-time-input:hover {
          border-color: #94a3b8;
        }
        .doctor-custom-time-input:focus {
          border-color: #2563eb;
          box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.14);
        }

        .doctor-slot-form-actions {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 8px;
          margin-top: 4px;
          padding-top: 8px;
          border-top: 1px solid #f1f5f9;
        }
        .doctor-slot-save-btn {
          height: 30px;
          padding: 0 14px;
          background: #16a34a;
          color: #ffffff;
          border: none;
          border-radius: 7px;
          font-size: 12px;
          font-weight: 600;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          cursor: pointer;
          transition: all 0.15s ease;
          box-shadow: 0 1px 3px rgba(22, 163, 74, 0.25);
        }
        .doctor-slot-save-btn:hover {
          background: #15803d;
          transform: translateY(-1px);
        }
        .doctor-slot-cancel-btn {
          height: 30px;
          padding: 0 12px;
          background: #ffffff;
          color: #64748b;
          border: 1px solid #cbd5e1;
          border-radius: 7px;
          font-size: 12px;
          font-weight: 500;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .doctor-slot-cancel-btn:hover {
          background: #f1f5f9;
          color: #334155;
        }
        .doctor-slot-delete-btn {
          margin-left: 2px;
          width: 15px;
          height: 15px;
          border-radius: 50%;
          border: none;
          background: transparent;
          color: #166534;
          display: grid;
          place-items: center;
          cursor: pointer;
          opacity: 0.75;
          transition: all 0.15s ease;
        }
        .doctor-slot-delete-btn:hover {
          opacity: 1;
          background: #bbf7d0;
          color: #dc2626;
        }
        .doctor-day-add-slot-btn {
          font-size: 10.5px;
          font-weight: 600;
          color: #2563eb;
          background: #eff6ff;
          border: 1px solid #bfdbfe;
          padding: 2px 7px;
          border-radius: 5px;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .doctor-day-add-slot-btn:hover {
          background: #dbeafe;
          transform: translateY(-1px);
        }
        .doctor-schedule-empty {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 24px 12px;
        }
        .doctor-week-grid {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .doctor-day-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 7px 11px;
          border-radius: 8px;
          background: #f8fafc;
          border: 1px solid #f1f5f9;
          font-size: 11.5px;
          min-height: 34px;
          transition: all 0.15s ease;
        }
        .doctor-day-row.has-slots {
          background: #ffffff;
          border-color: #e2e8f0;
          box-shadow: 0 1px 2px rgba(15, 23, 42, 0.02);
        }
        .doctor-day-name {
          font-weight: 700;
          color: #334155;
          width: 90px;
          flex-shrink: 0;
          letter-spacing: 0.02em;
        }
        .doctor-day-slots {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
          justify-content: flex-end;
        }
        .doctor-slot-pill {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 11px;
          font-weight: 600;
          color: #166534;
          background: #f0fdf4;
          border: 1px solid #bbf7d0;
          padding: 2.5px 8px;
          border-radius: 6px;
        }
        .doctor-slot-branch {
          font-size: 10px;
          color: #15803d;
          opacity: 0.85;
        }
        .doctor-day-off {
          font-size: 11px;
          color: #94a3b8;
          font-style: italic;
        }
        .doctor-grid-2col {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
          gap: 14px 20px;
        }
        .doctor-grid-1col {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .doctor-info-field {
          display: flex;
          flex-direction: column;
          gap: 3.5px;
        }
        .doctor-info-label {
          font-size: 11px;
          font-weight: 650;
          color: #64748b;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        .doctor-info-value {
          font-size: 13px;
          color: #0f172a;
          word-break: break-word;
        }
        .doctor-address-box {
          display: flex;
          align-items: flex-start;
          gap: 7px;
          background: #f8fafc;
          border: 1px solid #f1f5f9;
          padding: 10px 14px;
          border-radius: 9px;
          font-size: 12.5px;
          color: #334155;
          line-height: 1.45;
        }
        .doctor-profile-loading,
        .doctor-profile-error {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 80px 20px;
          text-align: center;
        }
      `}</style>
  );
}
