"use client";

import React, { useEffect, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import { AnimatePresence, motion } from "framer-motion";
import { Send, Bot, User as UserIcon, Loader2, FileText } from "lucide-react";

type Role = "user" | "assistant";

interface Message {
  id: string;
  role: Role;
  content: string;
  timestamp: string;
}

const uid = () =>
  (typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2));

async function callGeminiStream(
  userText: string,
  attachments: File[],
  onUpdate: (text: string) => void,
  onError: (error: string) => void
) {
  if (!userText.trim() && attachments.length === 0) return;

  const url = "/api/stream";

  const formData = new FormData();
  formData.append("message", userText);
  attachments.forEach((file) => {
    formData.append("files", file);
  });

  const res = await fetch(url, {
    method: "POST",
    body: formData, // Sending FormData directly
  });

  if (!res.ok) {
    const errorText = await res.text();
    console.error("API Error Response:", errorText);
    onError(`API Error: ${res.status} ${res.statusText} - ${errorText}`);
    return;
  }

  const reader = res.body?.getReader();
  if (!reader) {
    onError("No response body from API");
    return;
  }

  const decoder = new TextDecoder();
  let accumulated = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value, { stream: true });
      if (chunk) {
        accumulated += chunk;
        onUpdate(accumulated);
      }
    }
  } catch (err) {
    console.error("Stream reading error:", err);
    onError("An error occurred while reading the response stream.");
  }

  if (accumulated === "") {
    onError("No response received from the AI.");
  }
}

function MessageBubble({ message }: { message: Message }) {
  const isUser = message.role === "user";
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className={`flex w-full gap-3 ${isUser ? "justify-end" : "justify-start"}`}
    >
      {!isUser && (
        <Avatar className="h-8 w-8 shrink-0">
          <AvatarFallback>
            <Bot className="h-4 w-4" />
          </AvatarFallback>
        </Avatar>
      )}
      <div
        className={`max-w-[85%] sm:max-w-[70%] flex flex-col ${isUser ? "items-end" : "items-start"}`}
      >
        <div
          className={`rounded-2xl px-4 py-2 shadow-sm text-sm sm:text-base whitespace-pre-wrap leading-relaxed break-words backdrop-blur-sm ${
            isUser
              ? "bg-gradient-to-r from-purple-500 via-purple-400 to-purple-300 text-white"
              : "bg-white/70 border border-white/60"
          }`}
        >
          {message.content}
        </div>
        <span className="mt-1 text-[11px] text-muted-foreground/80">
          {isUser ? "You" : "Bot"} • {message.timestamp}
        </span>
      </div>
      {isUser && (
        <Avatar className="h-8 w-8 shrink-0">
          <AvatarFallback>
            <UserIcon className="h-4 w-4" />
          </AvatarFallback>
        </Avatar>
      )}
    </motion.div>
  );
}

function Composer({
  value,
  setValue,
  onSend,
  onAttach,
  attachments,
  disabled,
}: {
  value: string;
  setValue: (v: string) => void;
  onSend: () => void;
  onAttach: (files: File[]) => void;
  attachments: File[];
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      onSend();
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground/80">
          {attachments.map((file, index) => (
            <span key={index} className="rounded-md border p-1 px-2">
              {file.name}
            </span>
          ))}
        </div>
      )}
      <div className="flex items-end gap-2">
        <input
          type="file"
          accept="application/pdf"
          multiple
          className="hidden"
          ref={inputRef}
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            onAttach(files);
          }}
        />
        <Button
          type="button"
          onClick={() => inputRef.current?.click()}
          variant="outline"
          size="icon"
          className="h-12 w-12 rounded-2xl"
          disabled={disabled}
        >
          <FileText className="h-5 w-5" />
          <span className="sr-only">Attach file</span>
        </Button>
        <Textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Type your message..."
          className="min-h-[56px] max-h-40 resize-y"
          aria-label="Message input"
          disabled={disabled}
        />
        <Button
          onClick={onSend}
          disabled={disabled || (value.trim().length === 0 && attachments.length === 0)}
          size="icon"
          className="h-12 w-12 rounded-2xl"
        >
          {disabled ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
          <span className="sr-only">Send message</span>
        </Button>
      </div>
    </div>
  );
}

export default function ChatApp() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<File[]>([]);
  const [pending, setPending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMessages([
      {
        id: uid(),
        role: "assistant",
        content:
          "Hey! I'm a chat bot. Ask me anything, and you can also attach a PDF!",
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      },
    ]);
  }, []);

  const sendMessage = async () => {
    const trimmed = input.trim();
    if ((!trimmed && attachments.length === 0) || pending) return;

    const userMsg: Message = {
      id: uid(),
      role: "user",
      content: trimmed || "(File attached)",
      timestamp: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setAttachments([]); // Clear attachments after sending

    const botMessageId = uid();
    setMessages((prev) => [
      ...prev,
      {
        id: botMessageId,
        role: "assistant",
        content: "...",
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      },
    ]);
    setPending(true);

    try {
      await callGeminiStream(
        trimmed,
        attachments,
        (partial) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === botMessageId ? { ...m, content: partial } : m))
          );
        },
        (error) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === botMessageId ? { ...m, content: error } : m))
          );
        }
      );
    } catch (err: any) {
      console.error("API call failed:", err);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === botMessageId ? { ...m, content: `Error: ${err.message}` } : m
        )
      );
    } finally {
      setPending(false);
    }
  };

  useEffect(() => {
    if (bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages]);

  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-sky-300 via-sky-200/60 to-white transition-colors">
      <div className="mx-auto max-w-3xl px-3 sm:px-6 py-6 sm:py-10">
        <Card className="border-white/40 bg-white/50 backdrop-blur-md shadow-xl rounded-2xl">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/90 text-white shadow">
                <Bot className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-lg sm:text-xl">Chatbot</CardTitle>
                <p className="text-xs text-muted-foreground">
                  Type a message and get an instant AI reply
                </p>
              </div>
            </div>
          </CardHeader>
          <Separator className="bg-white/60" />
          <CardContent className="pt-4">
            <div className="h-[60vh] sm:h-[65vh] flex flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto rounded-xl border border-white/60 bg-white/60 p-4">
                <div className="flex flex-col gap-4">
                  <AnimatePresence initial={false}>
                    {messages.map((m) => (
                      <MessageBubble key={m.id} message={m} />
                    ))}
                  </AnimatePresence>
                  <div ref={bottomRef} />
                </div>
              </div>
              <div className="mt-3">
                <Composer
                  value={input}
                  setValue={setInput}
                  onSend={sendMessage}
                  onAttach={(files) => setAttachments(files)}
                  attachments={attachments}
                  disabled={pending}
                />
                <p className="mt-2 text-[11px] text-muted-foreground/80">
                  Shift + Enter for newline
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
        <footer className="mt-6 text-center text-xs text-muted-foreground">
          Built with Shadcn + Tailwind
        </footer>
      </div>
    </div>
  );
}