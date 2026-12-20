import type { Division } from "./plans.ts";
import type { Starter } from "./templates.ts";

function reply(text: string): string {
  return `Hi {first_name},\n\n${text}\n\nKind regards,\n{business}`;
}

export const STARTERS: Record<Division, readonly Starter[]> = {
  drive: [
    {
      key: "general",
      name: "General reply",
      when: "Any new enquiry",
      body: reply(
        "Thank you for getting in touch about {interest}. Is there anything in particular you’d like to know? I’d be happy to help."
      ),
    },
    {
      key: "available",
      name: "Availability",
      when: "When someone asks if the car is still available",
      body: reply(
        "Thank you for getting in touch about {interest}.\n\n[Confirm whether the car is still available.]\n\nIs there anything else you’d like to know about it?"
      ),
    },
    {
      key: "viewing",
      name: "Viewing or test drive",
      when: "When someone would like to see or drive the car",
      body: reply(
        "Thank you for getting in touch about {interest}. Would you like to have a look around the car, take it for a test drive, or both?\n\nLet me know which days and times would suit you and I’ll check what’s possible."
      ),
    },
    {
      key: "part_exchange",
      name: "Part exchange",
      when: "When someone has a car to part exchange",
      body: reply(
        "Thank you for asking about part exchange. Could you send me your car’s registration, current mileage and a brief description of its condition?\n\nIt would also be helpful to know about any damage or outstanding finance."
      ),
    },
    {
      key: "finance",
      name: "Finance enquiry",
      when: "When someone asks about financing a car",
      body: reply(
        "Thank you for getting in touch about {interest}. Would you like to talk through your finance questions over the phone?\n\nIf so, let me know a convenient time to call. Any finance is subject to status."
      ),
    },
    {
      key: "sold",
      name: "Car sold",
      when: "Once you’ve confirmed the car has been sold",
      body: reply(
        "Thank you for getting in touch about {interest}. I’m sorry, the car has now been sold.\n\nIf you’re still looking, just reply and let me know what you’re after."
      ),
    },
  ],

  estates: [
    {
      key: "general",
      name: "General reply",
      when: "Any new enquiry",
      body: reply(
        "Thank you for getting in touch about {interest}. How can I help?"
      ),
    },
    {
      key: "viewing",
      name: "Arrange a viewing",
      when: "When someone would like to view a property",
      body: reply(
        "Thank you for getting in touch about {interest}. Could you let me know a couple of days and times that would suit you for a viewing?\n\nI’ll check what’s possible and get back to you."
      ),
    },
    {
      key: "valuation",
      name: "Property valuation",
      when: "When someone asks about a valuation",
      body: reply(
        "Thank you for getting in touch about a valuation. Could you let me know the property address and whether you’re thinking of selling or letting?\n\nIt would be helpful to know if you have a particular timescale in mind."
      ),
    },
    {
      key: "unavailable",
      name: "Property unavailable",
      when: "Once you’ve confirmed the property is no longer available",
      body: reply(
        "Thank you for getting in touch about {interest}. I’m sorry, the property is no longer available.\n\nIf you’re still looking, just reply and let me know what you’re after."
      ),
    },
  ],

  partners: [
    {
      key: "general",
      name: "General reply",
      when: "Any new enquiry",
      body: reply(
        "Thank you for getting in touch about {interest}. Could you tell me a little more about what you have in mind and how we might help?"
      ),
    },
    {
      key: "call",
      name: "Arrange a call",
      when: "When a conversation would be helpful",
      body: reply(
        "Thank you for getting in touch. Would a short call be helpful to talk things through?\n\nIf so, let me know a couple of times that would suit you and the best number to reach you on."
      ),
    },
  ],
};
