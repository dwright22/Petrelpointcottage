import { BUSINESS } from '@/lib/site';

/**
 * The message button a guesthouse site would wire to WhatsApp. Here it is a
 * plain speech bubble that opens a note: no WhatsApp logo, no link, nothing
 * sent. A details element, so it opens and shuts with no script.
 */
export function Chat() {
  return (
    <details className="pp-chat">
      <summary>
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M4 5h16v11H10l-5 4v-4H4z" />
          <path d="M8 9h8M8 12h5" />
        </svg>
        <span className="pp-chat-word">Message us</span>
      </summary>
      <div className="pp-chat-note">
        <p>
          <strong>Sample button.</strong> On a real site this opens WhatsApp with the owner&apos;s number, so a guest can ask a question before
          booking.
        </p>
        <p>{`Here it sends nothing. The sample phone number is ${BUSINESS.phone}.`}</p>
      </div>
    </details>
  );
}
