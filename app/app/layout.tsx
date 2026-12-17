import { OperationNotification } from "@/components/operation-notification"
import { Metadata } from 'next'

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  }
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <>{children}<OperationNotification /></>;
}
