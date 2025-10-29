function checkData() {
    const id = document.getElementById("counter_id").value;

    // Example simple validation
    if (id === "1234") { // Replace with real logic or fetch call
        window.location.href = "/caller";
    } else {
        document.querySelector('.label_incorrect').style.display = 'block';
    }
}
