# Connecting an AI assistant

You can let an AI assistant that supports MCP, such as Claude or Cursor, act for you. Today it can check which account it acts for; the product's tools arrive here as they are built.

## Connect

1. After you sign in, the app shows the MCP server address. Choose **Copy** and add it as a remote MCP server in your assistant.
2. The assistant opens the app in your browser. Sign in if you are not signed in yet.
3. The app shows which assistant is asking and what it will be able to do. Choose **Allow**.

Your browser then goes back to the assistant. It acts as you and sees only your data. The assistants you allowed are listed after sign-in, with the date you allowed each.

For a task that takes several steps, the assistant can write a short program and run it with the `execute` tool instead of calling each tool in turn. The program runs in a sandbox with no access to anything but your own data, and stops after 10 seconds.

## Say no

Choose **Deny** on the same screen. The assistant gets nothing and goes back to where it started.

## Good to know

- The request to connect works for 10 minutes. If the app says it expired, start again from your assistant.
- Start from **Sign in**, not from **Create an account**. If you sign up during the connection, confirm your email and then connect again from the assistant.
