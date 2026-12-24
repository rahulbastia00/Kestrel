import Link from "next/link";
import { redirect } from "next/navigation";

import { InstantMeetingButton } from "@/components/meetings/instant-meeting-button";
import { MeetingStatusBadge } from "@/components/meetings/meeting-status";
import { MeetingActivityChart } from "@/components/app/dashboard/meeting-activity-chart";
import { MiniCalendar } from "@/components/app/dashboard/mini-calendar";
import { SetupChecklist } from "@/components/app/dashboard/setup-checklist";
import { Icon } from "@/components/ui/icon";
import { apiErrorMessage } from "@/lib/api/types";
import {
  formatDateTime,
  formatDuration,
  meetingTitle,
} from "@/lib/meetings/format";
import { summarizeMeetings } from "@/lib/meetings/dashboard";
import type { MeetingRecord } from "@/lib/meetings/types";
import { serverLoadAllMeetings } from "@/lib/server/api";
import { loadWorkspaceSession } from "@/lib/workspace/session";
import {
  isMembershipComplete,
  membershipRoleLabel,
} from "@/lib/workspace/types";

export default async function WorkspacePage() {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");
  const membership = session.selectedMembership;
  if (!membership) return null;
  if (!isMembershipComplete(membership)) redirect("/onboarding");

  const loaded = await serverLoadAllMeetings();
  const meetings: MeetingRecord[] = loaded.ok ? loaded.data : [];
  const { upcoming, recent, activeCount, completedCount, canceledCount } =
    summarizeMeetings(meetings);

  const profile = membership.profile;
  const displayName = profile?.name?.trim() || session.user.email.split("@")[0];
  const organizationName = membership.organization.name;

  return (
    <>
      <header className="page-header dashboard-header">
        <div className="page-title">
          <h1>Welcome, {displayName}</h1>
          <p>
            Keep meetings moving in {organizationName}. You&apos;re signed in as{" "}
            {membershipRoleLabel(membership.role).toLowerCase()}.
          </p>
        </div>
        <div className="dashboard-actions">
          <InstantMeetingButton />
          <Link className="secondary-button schedule-button link-button" href="/meetings/new">
            <Icon name="schedule" size={18} />
            Schedule meeting
          </Link>
        </div>
      </header>

      <SetupChecklist membership={membership} user={session.user} />

      {!loaded.ok && (
        <section className="panel resource-error dashboard-load-error" role="alert">
          <span className="resource-error-icon" aria-hidden="true">
            <Icon name="alert" size={20} />
          </span>
          <div>
            <h3>Meetings couldn&apos;t be loaded</h3>
            <p>{apiErrorMessage(loaded.body, "We couldn't load meeting activity.")}</p>
            <Link className="secondary-button link-button" href="/meetings">
              Open meetings
            </Link>
          </div>
        </section>
      )}

      <section className="dashboard-stats" aria-label="Meeting totals">
        <div>
          <span>All meetings</span>
          <strong>{meetings.length}</strong>
        </div>
        <div>
          <span>Upcoming</span>
          <strong>{upcoming.length}</strong>
        </div>
        <div>
          <span>In progress</span>
          <strong>{activeCount}</strong>
        </div>
        <div>
          <span>Ended</span>
          <strong>{completedCount}</strong>
        </div>
        <div>
          <span>Canceled</span>
          <strong>{canceledCount}</strong>
        </div>
      </section>

      <div className="dashboard-insights-grid">
        <MeetingActivityChart meetings={meetings} />
        <MiniCalendar meetings={meetings} />
      </div>

      <div className="dashboard-meetings-grid">
        <section className="panel dashboard-meeting-panel" aria-labelledby="upcoming-title">
          <div className="section-heading">
            <div>
              <h2 id="upcoming-title">Upcoming meetings</h2>
              <p>Based on real scheduled start times and active room states.</p>
            </div>
            <Link className="text-link-arrow" href="/meetings">
              All meetings
              <Icon name="arrow-right" size={16} />
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <div className="empty-inline">
              <Icon name="calendar" size={20} />
              <div>
                <strong>No upcoming meetings</strong>
                <p>Schedule one or start an instant meeting to see it here.</p>
              </div>
            </div>
          ) : (
            <ul className="compact-meeting-list">
              {upcoming.slice(0, 4).map((meeting) => (
                <li key={meeting.id}>
                  <Link className="compact-meeting-row" href={`/meetings/${meeting.id}`}>
                    <div className="compact-meeting-main">
                      <strong>{meetingTitle(meeting)}</strong>
                      <span>
                        {formatDateTime(meeting.startsAt)} · {formatDuration(meeting.startsAt, meeting.endsAt)}
                      </span>
                    </div>
                    <MeetingStatusBadge status={meeting.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel dashboard-meeting-panel" aria-labelledby="recent-title">
          <div className="section-heading">
            <div>
              <h2 id="recent-title">Recent meetings</h2>
              <p>Latest ended, canceled, or failed meeting records.</p>
            </div>
          </div>
          {recent.length === 0 ? (
            <div className="empty-inline">
              <Icon name="clock" size={20} />
              <div>
                <strong>No recent activity</strong>
                <p>Completed and canceled meetings will be listed here.</p>
              </div>
            </div>
          ) : (
            <ul className="compact-meeting-list">
              {recent.slice(0, 4).map((meeting) => (
                <li key={meeting.id}>
                  <Link className="compact-meeting-row" href={`/meetings/${meeting.id}`}>
                    <div className="compact-meeting-main">
                      <strong>{meetingTitle(meeting)}</strong>
                      <span>{formatDateTime(meeting.startsAt)}</span>
                    </div>
                    <MeetingStatusBadge status={meeting.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
