def greet(name=None, time_of_day=None):
    """
    Display a personalized greeting message.
    
    Args:
        name (str, optional): The name of the person to greet
        time_of_day (str, optional): The time of day (morning, afternoon, evening)
    """
    # Determine the appropriate greeting based on time_of_day
    if time_of_day:
        time_of_day = time_of_day.lower()
        if time_of_day == "morning":
            greeting = "Good morning"
        elif time_of_day == "afternoon":
            greeting = "Good afternoon"
        elif time_of_day == "evening":
            greeting = "Good evening"
        else:
            greeting = "Hello"
    else:
        greeting = "Hello"
    
    # Create personalized message
    if name:
        message = f"{greeting}, {name}!"
    else:
        message = f"{greeting}, friend!"
    
    print(message)
    print("Welcome! Hope you're having a wonderful day! 🌟")


def interactive_greet():
    """
    Interactive greeting that asks for user input.
    """
    print("=" * 40)
    name = input("What's your name? ")
    
    print("\nWhat time of day is it?")
    print("1. Morning")
    print("2. Afternoon")
    print("3. Evening")
    
    choice = input("Enter your choice (1-3): ")
    
    time_mapping = {
        "1": "morning",
        "2": "afternoon",
        "3": "evening"
    }
    
    time_of_day = time_mapping.get(choice, None)
    
    print("\n" + "=" * 40)
    greet(name, time_of_day)
    print("=" * 40)


# Run the interactive greeting when the script is executed
interactive_greet()