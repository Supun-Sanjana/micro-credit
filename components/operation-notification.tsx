"use client"

import { useEffect, useState } from "react"
import { X } from "lucide-react"

type Notification = { message: string; kind: "error" | "success" }
const eventName = "solida-operation-notification"

export function notify(message: string, kind: Notification["kind"] = "error") {
  window.dispatchEvent(new CustomEvent<Notification>(eventName, { detail: { message, kind } }))
}

export function OperationNotification() {
  const [notification, setNotification] = useState<Notification | null>(null)

  useEffect(() => {
    const show = (event: Event) => setNotification((event as CustomEvent<Notification>).detail)
    window.addEventListener(eventName, show)
    return () => window.removeEventListener(eventName, show)
  }, [])

  useEffect(() => {
    if (notification?.kind !== "success") return
    const timer = window.setTimeout(() => setNotification(null), 6000)
    return () => window.clearTimeout(timer)
  }, [notification])

  if (!notification) return null
  return (
    <div className="fixed bottom-20 right-4 z-[100] flex max-w-[calc(100vw-2rem)] items-start gap-3 rounded-xl border bg-card px-4 py-3 text-card-foreground shadow-lg sm:bottom-4 sm:max-w-sm">
      <p role={notification.kind === "error" ? "alert" : "status"} className={notification.kind === "error" ? "text-sm text-destructive" : "text-sm"}>
        {notification.message}
      </p>
      <button type="button" onClick={() => setNotification(null)} aria-label="Dismiss notification" className="rounded text-muted-foreground hover:text-foreground">
        <X size={16} />
      </button>
    </div>
  )
}
